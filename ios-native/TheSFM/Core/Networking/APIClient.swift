import Foundation

struct SessionCredential {
    let value: String
    let valid: @MainActor () -> Bool
    @MainActor var isCurrent: Bool { !Task.isCancelled && valid() }
}

struct APIClient {
    static let shared = APIClient(
        baseURL: SupabaseConfig.apiBaseURL,
        credential: nil
    )

    let baseURL: URL
    private let credential: SessionCredential?

    static func authorized(accessToken: SessionCredential) -> APIClient {
        APIClient(baseURL: SupabaseConfig.apiBaseURL, credential: accessToken)
    }

    @MainActor
    private func perform(_ original: URLRequest) async throws -> (Data, URLResponse) {
        var request = original
        try Task.checkCancellation()
        if let credential {
            guard credential.isCurrent else { throw CancellationError() }
            request.setValue("Bearer \(credential.value)", forHTTPHeaderField: "Authorization")
        }
        let result = try await URLSession.shared.data(for: request)
        try Task.checkCancellation()
        if let credential, !credential.isCurrent { throw CancellationError() }
        return result
    }

    func get<Response: Decodable>(_ path: String, timeout: TimeInterval = 15) async throws -> Response {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL, url.host == baseURL.host, url.scheme == "https" else { throw APIClientError.invalidResponse }
        var request = URLRequest(url: url)
        request.timeoutInterval = timeout
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        let (data, response) = try await perform(request)
        guard let httpResponse = response as? HTTPURLResponse, 200..<300 ~= httpResponse.statusCode else {
            throw APIClientError.invalidResponse
        }

        return try JSONDecoder().decode(Response.self, from: data)
    }

    func send(_ path: String, method: String, body: Data) async throws {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL, url.host == baseURL.host, url.scheme == "https" else { throw APIClientError.invalidResponse }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = method
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let (_, response) = try await perform(request)
        guard let response = response as? HTTPURLResponse, 200..<300 ~= response.statusCode else { throw APIClientError.invalidResponse }
    }

    func send<Response: Decodable>(_ path: String, method: String, body: Data, as: Response.Type, timeout: TimeInterval = 15) async throws -> Response {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL, url.host == baseURL.host, url.scheme == "https" else { throw APIClientError.invalidResponse }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        request.httpMethod = method; request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let (data, response) = try await perform(request)
        guard let response = response as? HTTPURLResponse, 200..<300 ~= response.statusCode else { throw APIClientError.invalidResponse }
        return try JSONDecoder().decode(Response.self, from: data)
    }

    /// Reads a section the website describes as data, or performs one of its
    /// actions. A refusal carries the website's own sentence for the reader.
    func page(_ path: String, body: Data?) async throws -> SFMPage {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL, url.host == baseURL.host, url.scheme == "https" else { throw APIClientError.invalidResponse }
        // Live prices and analysis can take the website most of a minute.
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 65)
        request.httpMethod = body == nil ? "GET" : "POST"
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, _) = try await perform(request)
        let answer = try JSONDecoder().decode(SFMPageAnswer.self, from: data)
        guard answer.ok, let screen = answer.screen else { throw SFMPageProblem(code: answer.code ?? "UNAVAILABLE", message: answer.message) }
        return screen
    }

    /// Small private attachments only. The caller validates the chosen file and
    /// the server independently enforces ownership, MIME type and the 10 MB cap.
    func upload(_ path: String, fields: [String: String], file: MultipartFile) async throws {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL, url.host == baseURL.host, url.scheme == "https" else { throw APIClientError.invalidResponse }
        let boundary = "THE-SFM-" + UUID().uuidString
        var body = Data()
        func append(_ value: String) { body.append(value.data(using: .utf8)!) }
        for (key, value) in fields {
            append("--\(boundary)\r\n")
            append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n")
            append(value)
            append("\r\n")
        }
        let name = file.name.replacingOccurrences(of: "[\\r\\n\\\"]", with: "-", options: .regularExpression)
        append("--\(boundary)\r\n")
        append("Content-Disposition: form-data; name=\"file\"; filename=\"\(name)\"\r\n")
        append("Content-Type: \(file.mimeType)\r\n\r\n")
        body.append(file.data)
        append("\r\n--\(boundary)--\r\n")

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (_, response) = try await perform(request)
        guard let response = response as? HTTPURLResponse, 200..<300 ~= response.statusCode else { throw APIClientError.invalidResponse }
    }
}

struct MultipartFile {
    let name: String
    let mimeType: String
    let data: Data
}

enum APIClientError: Error {
    case invalidResponse
}
