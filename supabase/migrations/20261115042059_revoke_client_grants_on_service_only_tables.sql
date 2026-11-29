-- Defense in depth: these tables have RLS enabled with no policies and are
-- only ever accessed by service_role / SECURITY DEFINER functions (which run
-- with the function owner's privileges). The table-level anon/authenticated
-- grants are therefore unused, and their only effect is that a future
-- accidental permissive policy -- or an RLS toggle -- would immediately expose
-- financial data to the anon role. Revoking them has no functional impact
-- today and is reversible with GRANT.
revoke all on public.sharia_evidence_items      from anon, authenticated;
revoke all on public.sharia_financial_values    from anon, authenticated;
revoke all on public.sharia_security_identities from anon, authenticated;
revoke all on public.sharia_source_documents    from anon, authenticated;
revoke all on public.trader_assets              from anon, authenticated;
revoke all on public.trader_cache               from anon, authenticated;
revoke all on public.trader_provider_status     from anon, authenticated;
revoke all on public.trader_scan_results        from anon, authenticated;
revoke all on public.trader_scan_runs           from anon, authenticated;
