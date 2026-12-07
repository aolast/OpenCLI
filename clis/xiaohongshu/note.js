/**
 * Xiaohongshu note — read full note content from a public note page.
 *
 * Extracts title, author, description text, and engagement metrics
 * (likes, collects, comment count) via DOM extraction.
 *
 * Requires a full Xiaohongshu note URL with xsec_token.
 */
import { cli, Strategy } from '@jackwener/opencli/registry';
import { AuthRequiredError, CliError, CommandExecutionError, EmptyResultError } from '@jackwener/opencli/errors';
import { parseNoteId, buildNoteUrl } from './note-helpers.js';
import { readXhsDetailPage } from './risk-control.js';
/** Extract stable note metadata, ordered media, and rendered interaction counts. */
export function buildNoteExtractJs(requestedNoteId = '', webHost = 'www.xiaohongshu.com') {
    const encodedNoteId = JSON.stringify(String(requestedNoteId || ''));
    const encodedWebHost = JSON.stringify(String(webHost || 'www.xiaohongshu.com'));
    return `
      (() => {
        const requestedNoteId = ${encodedNoteId}
        const configuredWebHost = ${encodedWebHost}
        const activeWebHost = location.hostname.endsWith('rednote.com') ? 'www.rednote.com' : configuredWebHost
        const bodyText = document.body?.innerText || ''
        const loginWall = /登录后查看|请登录/.test(bodyText)
        const notFound = /页面不见了|笔记不存在|无法浏览/.test(bodyText)
        const securityBlock = /安全限制|访问链接异常/.test(bodyText)
          || /website-login\\/error|error_code=300017|error_code=300031/.test(location.href)

        const clean = (el) => (el?.textContent || '').replace(/\\s+/g, ' ').trim()
        const cleanValue = (value) => value == null ? '' : String(value).trim()
        const pathMatch = (location.pathname || '').match(
          /\\/(?:explore|note|search_result|discovery\\/item)\\/([a-f0-9]+)|\\/user\\/profile\\/[^/?#]+\\/([a-f0-9]+)/i
        )
        const noteId = pathMatch?.[1] || pathMatch?.[2] || requestedNoteId
        const canonicalUrl = noteId ? 'https://' + activeWebHost + '/explore/' + encodeURIComponent(noteId) : ''

        const getStructuredNote = () => {
          const state = window.__INITIAL_STATE__
          const noteData = state?.note?.noteDetailMap || state?.note?.note || {}
          if (!noteData || typeof noteData !== 'object') return null
          for (const id of [...new Set([noteId, requestedNoteId].filter(Boolean))]) {
            const entry = noteData[id]
            const note = entry?.note || entry
            if (note && typeof note === 'object') return note
          }
          const keys = Object.keys(noteData)
          if (keys.length === 1) {
            const entry = noteData[keys[0]]
            const note = entry?.note || entry
            if (note && typeof note === 'object') return note
          }
          return null
        }
        const note = getStructuredNote()

        // Scope generic selectors to the active note, away from recommendations.
        const scope = document.querySelector('#noteContainer')
        const title = (scope
          ? clean(scope.querySelector('#detail-title, .title'))
          : clean(document.querySelector('#detail-title')))
          || cleanValue(note?.title ?? note?.displayTitle ?? note?.display_title)
        const desc = (scope
          ? clean(scope.querySelector('#detail-desc, .desc, .note-text'))
          : clean(document.querySelector('#detail-desc, .note-text')))
          || cleanValue(note?.desc ?? note?.content)
        const authorLink = (scope || document).querySelector(
          '.author-wrapper a[href*="/user/profile/"], a.username[href*="/user/profile/"]'
        )
        const authorHref = authorLink?.getAttribute('href') || ''
        const authorPath = authorHref.match(/\\/user\\/profile\\/([^/?#]+)/)
        const structuredUser = note?.user || note?.userInfo || note?.user_info || {}
        const authorId = cleanValue(
          structuredUser.userId ?? structuredUser.user_id ?? structuredUser.id ?? note?.userId ?? authorPath?.[1]
        )
        const author = clean((scope || document).querySelector('.username, .author-wrapper .name'))
          || cleanValue(structuredUser.nickname ?? structuredUser.nickName ?? structuredUser.name)
        const authorUrl = authorId
          ? 'https://' + activeWebHost + '/user/profile/' + encodeURIComponent(authorId)
          : ''

        // Scope to .interact-container so comment action counts are never
        // mistaken for the note's top-level engagement counts.
        const likeNode = document.querySelector('.interact-container .like-wrapper .count')
        const likes = clean(likeNode)
        const likesPresent = Boolean(likeNode)
        const collects = clean(document.querySelector('.interact-container .collect-wrapper .count'))
        const comments = clean(document.querySelector('.interact-container .chat-wrapper .count'))

        const tags = []
        const seenTags = new Set()
        const pushTag = (value) => {
          const tag = cleanValue(value)
          if (tag && !seenTags.has(tag)) {
            seenTags.add(tag)
            tags.push(tag)
          }
        }
        document.querySelectorAll('#detail-desc a.tag, #detail-desc a[href*="search_result"]').forEach(el => {
          pushTag(el.textContent)
        })
        for (const tag of Array.isArray(note?.tagList) ? note.tagList : []) {
          pushTag(tag?.name ?? tag?.title ?? tag)
        }

        const normalizePublishedAt = (value) => {
          if (value == null || value === '') return ''
          let candidate = value
          if (typeof candidate === 'string' && /^\\d+$/.test(candidate.trim())) candidate = Number(candidate)
          if (typeof candidate === 'number') {
            if (!Number.isFinite(candidate) || candidate <= 0) return ''
            if (candidate < 1e12) candidate *= 1000
          }
          const date = new Date(candidate)
          return Number.isNaN(date.getTime()) ? '' : date.toISOString()
        }
        const publishedAt = normalizePublishedAt(
          note?.time ?? note?.publishTime ?? note?.publish_time ?? note?.createdAt ?? note?.createTime
        )

        const media = []
        const seenMedia = new Set()
        const normalizeMediaUrl = (value) => {
          const raw = cleanValue(value)
          if (!raw || raw.startsWith('blob:')) return ''
          if (raw.startsWith('//')) return 'https:' + raw
          try { return new URL(raw, location.href).href } catch { return '' }
        }
        const pushMedia = (type, value) => {
          const url = normalizeMediaUrl(value)
          if (!url) return
          const key = type + ':' + url
          if (seenMedia.has(key)) return
          seenMedia.add(key)
          media.push({ type, url })
        }

        let structuredVideoUsed = false
        const video = note?.video
        if (video) {
          const directVideo = video.url || video.originVideoKey || video.consumer?.originVideoKey
          if (directVideo) {
            pushMedia('video', /^https?:/.test(directVideo) ? directVideo : 'https://sns-video-bd.xhscdn.com/' + directVideo)
            structuredVideoUsed = true
          }
          const streams = video.media?.stream?.h264 || []
          for (const stream of streams) {
            if (stream?.masterUrl) {
              pushMedia('video', stream.masterUrl)
              structuredVideoUsed = true
            }
          }
        }
        if (!structuredVideoUsed) {
          document.querySelectorAll('video source, video[src], .player video, .video-player video').forEach(el => {
            pushMedia('video', el.src || el.getAttribute('src'))
          })
        }

        let structuredImagesUsed = false
        const imageList = Array.isArray(note?.imageList) ? note.imageList : []
        for (const image of imageList) {
          const candidate = image?.urlDefault || image?.urlPre || image?.url
            || image?.infoList?.find(item => item?.imageScene === 'WB_DFT')?.url
            || image?.infoList?.[0]?.url
          if (candidate) {
            pushMedia('image', candidate)
            structuredImagesUsed = true
          }
        }
        if (!structuredImagesUsed) {
          const selectors = [
            '.swiper-slide img', '.carousel-image img', '.note-slider img',
            '.note-image img', '.image-wrapper img',
            '#noteContainer .media-container img[src*="xhscdn"]',
            'img[src*="ci.xiaohongshu.com"]'
          ]
          for (const selector of selectors) {
            document.querySelectorAll(selector).forEach(img => {
              pushMedia('image', img.src || img.getAttribute('data-src'))
            })
          }
        }

        return {
          pageUrl: location.href,
          securityBlock,
          loginWall,
          notFound,
          id: noteId,
          url: canonicalUrl,
          title,
          desc,
          author,
          author_id: authorId,
          author_url: authorUrl,
          published_at: publishedAt,
          published_at_source: publishedAt ? 'initial_state' : '',
          likes,
          likesPresent,
          collects,
          comments,
          tags,
          media,
        }
      })()
    `;
}
export const NOTE_EXTRACT_JS = buildNoteExtractJs();
// A loaded bar renders a zero collect/comment count as its localized label,
// and a zero like count as either its label ('赞' / 'Like') or an empty string.
// So an empty like count only means 0 once the other two counts have loaded;
// anything else unrecognised is unknown, never 0 — the body can render before the bar.
const ZERO_LABEL_PATTERNS = {
    likes: /^(?:赞|like|likes)$/i,
    collects: /^(?:收藏|collect|collects|favorite|favorites|save|saves|star|stars)$/i,
    comments: /^(?:评论|comment|comments)$/i,
};
const COUNT_FIELDS = Object.keys(ZERO_LABEL_PATTERNS);
const COUNT_POLL_ATTEMPTS = 10;
const COUNT_POLL_INTERVAL_S = 1;
const XHS_NOTE_SITE = {
    site: 'xiaohongshu',
    displayName: 'Xiaohongshu',
    webHost: 'www.xiaohongshu.com',
    cookieRoot: 'xiaohongshu.com',
    allowedHosts: ['xiaohongshu.com', 'www.xiaohongshu.com'],
};
function unloadedCounts(d) {
    const recognised = (field) => {
        const val = String(d[field] || '').trim();
        return /^\d/.test(val) || ZERO_LABEL_PATTERNS[field].test(val);
    };
    const missing = ['collects', 'comments'].filter((field) => !recognised(field));
    if (!recognised('likes') && (missing.length || d.likes || !d.likesPresent))
        missing.unshift('likes');
    return missing;
}
const countValue = (v) => /^\d/.test(v) ? v : '0';

export async function runNote(page, kwargs, siteConfig = XHS_NOTE_SITE) {
    const {
        site = 'xiaohongshu',
        displayName = 'Xiaohongshu',
        webHost = 'www.xiaohongshu.com',
        cookieRoot = 'xiaohongshu.com',
        allowedHosts = [cookieRoot, webHost],
        signedUrlHint,
    } = siteConfig;
    const commandId = `${site}/note`;
    const commandLabel = `${site} note`;
    const raw = String(kwargs['note-id']);
    const noteId = parseNoteId(raw);
    const url = buildNoteUrl(raw, {
        commandName: commandLabel,
        cookieRoot,
        ...(signedUrlHint ? { signedUrlHint } : {}),
    });
    // readXhsDetailPage paces the navigation and retries once through a
    // cooldown if risk control soft-blocks the page (throws SECURITY_BLOCK
    // when still blocked after the retry).
    const extractJs = buildNoteExtractJs(noteId, webHost);
    const data = await readXhsDetailPage(page, {
        url,
        extractJs,
        siteName: displayName,
        securityHelp: /^https?:\/\//.test(raw)
            ? 'The page may be temporarily restricted. Try again later or from a different session.'
            : 'Try using a full URL from search results (with xsec_token) instead of a bare note ID.',
    });
    if (!data || typeof data !== 'object') {
        throw new EmptyResultError(commandId, 'Unexpected evaluate response');
    }
    if (data.loginWall) {
        throw new AuthRequiredError(webHost, 'Note content requires login');
    }
    if (data.notFound) {
        throw new EmptyResultError(commandId, `Note ${noteId} not found or unavailable — it may have been deleted or restricted`);
    }
    const d = data;
    // A note may legitimately have no title, but a real note page always
    // renders an author. If both are missing, the page failed to load.
    if (!d.title && !d.author) {
        throw new EmptyResultError(commandId, 'The note page loaded without visible content. The note may be deleted or restricted.');
    }
    for (let i = 0; i < COUNT_POLL_ATTEMPTS && unloadedCounts(d).length; i++) {
        await page.wait({ time: COUNT_POLL_INTERVAL_S });
        const fresh = await page.evaluate(extractJs);
        if (!fresh || typeof fresh !== 'object' || Array.isArray(fresh)) {
            throw new CommandExecutionError('Unexpected note response while waiting for interaction counts');
        }
        if (fresh.securityBlock) {
            throw new CliError('SECURITY_BLOCK', `${displayName} blocked the note while interaction counts were loading.`);
        }
        if (fresh.loginWall) {
            throw new AuthRequiredError(webHost, 'Note content requires login');
        }
        if (fresh.notFound) {
            throw new EmptyResultError(commandId, `Note ${noteId} is no longer available`);
        }
        let currentUrl;
        try { currentUrl = new URL(fresh.pageUrl); } catch { /* rejected below */ }
        if (!currentUrl || !allowedHosts.includes(currentUrl.hostname)
            || parseNoteId(currentUrl.href) !== noteId) {
            throw new CommandExecutionError('The note page changed while interaction counts were loading');
        }
        for (const field of [...COUNT_FIELDS, 'likesPresent'])
            d[field] = fresh[field];
    }
    const missing = unloadedCounts(d);
    if (missing.length) {
        throw new CliError(
            'COUNTS_NOT_LOADED',
            `${commandLabel}: the interaction bar did not load ${missing.join(', ')}`,
            'Keep the browser automation window visible (not minimized or covered) and retry later.',
        );
    }
    const rows = [
        { field: 'id', value: d.id || noteId },
        { field: 'url', value: d.url || `https://${webHost}/explore/${encodeURIComponent(noteId)}` },
        { field: 'title', value: d.title || '' },
        { field: 'author', value: d.author || '' },
        { field: 'author_id', value: d.author_id || '' },
        { field: 'author_url', value: d.author_url || '' },
        { field: 'published_at', value: d.published_at || '' },
        { field: 'published_at_source', value: d.published_at_source || '' },
        { field: 'content', value: d.desc || '' },
        { field: 'likes', value: countValue(d.likes || '') },
        { field: 'collects', value: countValue(d.collects || '') },
        { field: 'comments', value: countValue(d.comments || '') },
        { field: 'media', value: Array.isArray(d.media) ? d.media : [] },
    ];
    if (d.tags?.length) {
        rows.push({ field: 'tags', value: d.tags.join(', ') });
    }
    return rows;
}

export const command = cli({
    site: 'xiaohongshu',
    name: 'note',
    access: 'read',
    description: '获取小红书笔记正文和互动数据',
    domain: 'www.xiaohongshu.com',
    strategy: Strategy.COOKIE,
    navigateBefore: false,
    args: [
        { name: 'note-id', required: true, positional: true, help: 'Full Xiaohongshu note URL with xsec_token' },
    ],
    columns: ['field', 'value'],
    func: async (page, kwargs) => runNote(page, kwargs, XHS_NOTE_SITE),
});
