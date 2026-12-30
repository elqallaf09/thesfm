import type { MobileScreen, PageAction } from '@/lib/mobile/pageContract';
import { invalid, moment, PageProblem, plain, say, unavailable, UUID, type PageContext } from './context';

type Post = { id: string; author_id: string; display_name: string; body: string; created_at: string };
const CURSOR = /^(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|\+00:00))\|([0-9a-f-]{36})$/i;

async function act(context: PageContext) {
  const { lang, values } = context;
  const { client } = await context.owner();
  const action = context.action!, target = context.id;
  let body: string | null = null, name: string | null = null, done: string;
  if (action === 'publish') {
    body = values.body?.trim() ?? ''; name = values.name?.trim() ?? '';
    if (name.length < 2 || name.length > 60) throw invalid(lang, 'اسم النشر من حرفين إلى 60 حرفاً.', 'The display name has 2 to 60 characters.', 'Le pseudonyme compte de 2 à 60 caractères.');
    if (body.length < 5 || body.length > 2000) throw invalid(lang, 'اكتب من 5 إلى 2000 حرف.', 'Write 5 to 2,000 characters.', 'Écrivez de 5 à 2 000 caractères.');
    if (values.consent !== 'true') throw invalid(lang, 'وافق على ظهور النص للأعضاء.', 'Agree to show the text to members.', 'Acceptez l’affichage du texte aux membres.');
    done = say(lang, 'انتشر المنشور للأعضاء.', 'Post published to members.', 'Publication visible par les membres.');
  } else {
    if (!target || !UUID.test(target) || !['delete', 'report', 'block', 'unblock'].includes(action)) throw invalid(lang, 'العملية غير معروفة.', 'Unknown action.', 'Action inconnue.');
    if (action === 'report') {
      body = context.reason?.trim() ?? '';
      if (body.length < 5 || body.length > 500) throw invalid(lang, 'اكتب سبب البلاغ من 5 إلى 500 حرف.', 'Give a reason of 5 to 500 characters.', 'Indiquez un motif de 5 à 500 caractères.');
    }
    done = action === 'report' ? say(lang, 'وصل البلاغ وانخفى المنشور عنك.', 'Reported and hidden for you.', 'Signalé et masqué pour vous.')
      : action === 'block' ? say(lang, 'انحظر الكاتب.', 'Author blocked.', 'Auteur bloqué.')
        : action === 'unblock' ? say(lang, 'انشال الحظر.', 'Author unblocked.', 'Auteur débloqué.') : say(lang, 'انحذف المنشور.', 'Post deleted.', 'Publication supprimée.');
  }
  const result = await client.rpc('sfmer_action', { p_action: action, p_target: action === 'publish' ? null : target, p_body: body, p_name: name });
  if (result.error) {
    if (result.error.message.includes('RATE_LIMIT')) throw new PageProblem('RATE_LIMITED', 429, say(lang, 'وصلت حد النشر هذي الساعة. جرّب لاحقاً.', 'You have reached this hour’s posting limit. Try later.', 'Limite de publication horaire atteinte. Réessayez plus tard.'));
    throw new PageProblem('SAVE_UNAVAILABLE', 409, say(lang, 'ما تمت العملية. حدّث الصفحة وأعد المحاولة.', 'That did not work. Refresh and try again.', 'L’action a échoué. Actualisez et réessayez.'));
  }
  return done;
}

export async function sfmerPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context;
  const { userId, client } = await context.owner();
  const message = context.action ? await act(context) : undefined;
  const cursor = CURSOR.exec(params.get('before') ?? '');
  let query = client.from('sfmer_posts').select('id,author_id,display_name,body,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(21);
  if (cursor) query = query.or(`created_at.lt.${cursor[1]},and(created_at.eq.${cursor[1]},id.lt.${cursor[2]})`);
  const [posts, blocks, profile] = await Promise.all([query, client.from('sfmer_blocks').select('blocked_user_id').eq('user_id', userId).limit(100), client.from('sfmer_profiles').select('display_name').eq('user_id', userId).maybeSingle()]);
  if (posts.error || blocks.error || profile.error) throw unavailable(lang);
  const rows = posts.data as Post[], shown = rows.slice(0, 20), last = shown.at(-1);
  const actions = (post: Post): PageAction[] => post.author_id === userId
    ? [{ action: 'delete', id: post.id, label: say(lang, 'حذف', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, 'تحذف منشورك؟', 'Delete your post?', 'Supprimer votre publication ?') }]
    : [
      { action: 'report', id: post.id, label: say(lang, 'بلّغ وأخفِ', 'Report and hide', 'Signaler et masquer'), prompt: say(lang, 'سبب البلاغ', 'Reason for the report', 'Motif du signalement') },
      { action: 'block', id: post.id, label: say(lang, 'احظر الكاتب', 'Block author', 'Bloquer l’auteur'), destructive: true, confirm: say(lang, 'تحظر الكاتب؟ ما بتشوف منشوراته.', 'Block this author? You will not see their posts.', 'Bloquer cet auteur ? Vous ne verrez plus ses publications.') },
    ];
  return {
    title: 'SFMer', message,
    blocks: [
      { kind: 'text', body: say(lang, 'مساحة نقاش بين الأعضاء. الأسماء يختارها أصحابها، والمنشورات آراء وليست توصيات. لا تنشر بيانات حساباتك.', 'A discussion space for members. Names are self-chosen and posts are opinions, not advice. Do not post account details.', 'Un espace d’échange entre membres. Les noms sont libres et les publications sont des avis. Ne partagez pas vos données de compte.') },
      { kind: 'rows', title: say(lang, 'أحدث المنشورات', 'Latest posts', 'Publications récentes'), empty: say(lang, 'كن أول من يفتح نقاشاً.', 'Start the first conversation.', 'Lancez la première discussion.'), items: [
        ...shown.map(post => ({ id: post.id, title: post.display_name, detail: `${post.body}\n${moment(post.created_at, lang)}`, actions: actions(post) })),
        ...(rows.length > 20 && last ? [{ id: 'older', title: say(lang, 'منشورات أقدم', 'Older posts', 'Publications plus anciennes'), link: { page: 'sfmer', params: { before: `${last.created_at}|${last.id}` } } }] : []),
      ] },
      { kind: 'form', method: 'POST', action: 'publish', title: say(lang, 'اكتب منشوراً', 'Write a post', 'Écrire une publication'), submit: say(lang, 'انشر للأعضاء', 'Publish to members', 'Publier pour les membres'), fields: [
        { key: 'name', type: 'text', required: true, label: say(lang, 'اسم النشر', 'Display name', 'Pseudonyme'), value: profile.data?.display_name ?? undefined },
        { key: 'body', type: 'multiline', required: true, label: say(lang, 'فكرتك أو سؤالك', 'Your idea or question', 'Votre idée ou question') },
        { key: 'consent', type: 'toggle', required: true, label: say(lang, 'أوافق على ظهور النص واسم النشر للأعضاء المسجلين.', 'I agree to show this text and name to signed-in members.', 'J’accepte de montrer ce texte et ce nom aux membres connectés.') },
      ] },
      ...(blocks.data.length ? [{ kind: 'rows' as const, title: say(lang, 'الحسابات المحظورة', 'Blocked accounts', 'Comptes bloqués'), items: blocks.data.map((block, index) => ({ id: block.blocked_user_id, title: say(lang, `عضو محظور ${plain(index + 1, lang, 0)}`, `Blocked member ${index + 1}`, `Membre bloqué ${index + 1}`), actions: [{ action: 'unblock', id: block.blocked_user_id, label: say(lang, 'شيل الحظر', 'Unblock', 'Débloquer') }] })) }] : []),
    ],
  };
}
