/**
 * Node checks for alerts-channel feed rules (union, expiry, posters, paging).
 * Run: node scripts/verify-alerts-channel.mjs
 */
import {
    parseNoticeBucket,
    isNoticeRecord,
    mergeUnionNotices,
    noticeScopeKeys,
    isNoticeLive,
    highestSeverity,
    pageAlertsFeed,
    sanitizeAlertImageUrl,
    collectNoticeImageUrls,
    splitAlertTitleAndBody,
    hoistAlertImagesFromHtml,
    layoutAlertPost,
    alertPosterGridPlan,
    alertPosterGridClass,
    legacyInstalledAlertImages,
    messageWithLegacyAlertImages,
    noticeForInstalledPhones,
    LEGACY_ALERT_IMAGE_MAX,
    sanitizeInlineAlertImageUrl,
    sanitizeAlertVideoUrl,
    alertVideoKind,
    alertVideoPosterUrl,
    alertVideoEmbedUrl,
    renderAlertVideoMarkup,
    videoPosterMap,
    sanitizeAlertPdfUrl,
    renderAlertPdfMarkup,
    preferSavedPosterSrc,
    shouldIgnoreAlertLongPress,
    shouldForceOpen,
    pickAutoOpenNotice,
    seenStorageKey,
    buildNoticesMeta,
    summarizeAlertReactions,
    buildAlertReactionBreakdown,
    stripAlertSignoffHtml,
    noticeScopeLabel,
    ALERTS_PAGE_SIZE,
    ALERT_REACTION_KEYS,
    isNoticePinned,
    sortAlertsFeed,
    alertCopyNeedsSeeMore,
    ALERT_SEE_MORE_WINDOW,
    alertSeeMoreLimit,
    clipHtmlToTextLength,
    buildAlertSeeMoreMarkup,
    expandAlertSeeMore,
} from '../src/lib/alerts-feed.js';
import { readFileSync } from 'node:fs';
import { firstHttpUrl, linkPreviewMarkup } from '../src/lib/link-preview.js';
import { imageMimeForUrl } from '../src/lib/alert-image-cache.js';

const failures = [];
function assert(cond, msg) {
    if (!cond) failures.push(msg);
}

const now = 1_700_000_000_000;

{
    const keys = noticeScopeKeys('GP', 'pta-mabopane');
    assert(keys.includes('all') && keys.includes('all_GP') && keys.includes('pta-mabopane'), `union keys ${keys}`);
    const wc = noticeScopeKeys('WC', 'pta-kempton');
    assert(wc.includes('all_WC') && !wc.includes('all_GP'), 'WC must not include GP region key');
}

{
    assert(isNoticeLive({ expiresAt: now + 1000 }, now), 'future expiry is live');
    assert(!isNoticeLive({ expiresAt: now - 1000 }, now), 'past expiry is not live');
    assert(isNoticeLive({ message: 'x' }, now), 'no expiry is live');
}

{
    const single = parseNoticeBucket({ id: '1', message: 'A', expiresAt: now + 1 }, 'all', now);
    assert(single.length === 1 && single[0].id === '1' && single[0]._sourceKey === 'all', 'legacy single notice');

    const map = parseNoticeBucket({
        a: { id: 'a', message: 'A', postedAt: 1, expiresAt: now + 1 },
        b: { id: 'b', message: 'B', postedAt: 2, expiresAt: now - 1 },
        c: { id: 'c', message: 'C', postedAt: 3, expiresAt: now + 1 },
    }, 'all_GP', now);
    assert(map.length === 2 && map.every((n) => n.id !== 'b'), `expired dropped: ${map.map((n) => n.id)}`);
    assert(map.every((n) => n._sourceKey === 'all_GP'), 'child notices keep source key');

    const imageOnly = parseNoticeBucket({
        poster: { id: 'p1', imageUrls: ['/images/alerts/a.png'], postedAt: 1, expiresAt: now + 1 },
        empty: { id: 'skip' },
    }, 'all', now);
    assert(imageOnly.length === 1 && imageOnly[0].id === 'p1', `image-only child is kept: ${imageOnly.map((n) => n.id)}`);
    assert(isNoticeRecord({ imageUrls: ['/images/alerts/a.png'] }), 'imageUrls counts as a notice');

    const pollOnly = parseNoticeBucket({
        poster: { id: 'poll-only', poll: { active: true, question: 'Keep Saturday trains?' }, postedAt: 1, expiresAt: now + 1 },
        empty: { id: 'skip' },
    }, 'all', now);
    assert(pollOnly.length === 1 && pollOnly[0].id === 'poll-only', `poll-only child is kept: ${pollOnly.map((n) => n.id)}`);
    assert(isNoticeRecord({ poll: { active: true, question: 'Q' } }), 'poll counts as a notice');
}

{
    const route = [{ id: 'r1', message: 'route', severity: 'info', postedAt: 10, _sourceKey: 'pta-mabopane' }];
    const region = [{ id: 'g1', message: 'gp', severity: 'warning', postedAt: 20, _sourceKey: 'all_GP' }];
    const global = [{ id: 'n1', message: 'all', severity: 'critical', postedAt: 5, _sourceKey: 'all' }];
    const merged = mergeUnionNotices([global, region, route]);
    assert(merged.length === 3, `union keeps all scopes, got ${merged.length}`);
    assert(merged[0].id === 'n1' && merged[2].id === 'g1', 'chronological oldest-first');
    assert(highestSeverity(merged) === 'critical', 'highest severity is critical');
    const pinnedFeed = sortAlertsFeed([
        { id: 'old', postedAt: 1 },
        { id: 'pin', postedAt: 2, pinned: true, pinnedAt: 9 },
        { id: 'new', postedAt: 8 },
    ]);
    assert(pinnedFeed[2].id === 'pin' && pinnedFeed[0].id === 'old' && pinnedFeed[1].id === 'new', `pinned sits at the bottom ${pinnedFeed.map((n) => n.id)}`);
    assert(isNoticePinned({ pinned: true }) && !isNoticePinned({}), 'pinned flag helper');
}

{
    const list = Array.from({ length: 14 }, (_, i) => ({ id: String(i), postedAt: i }));
    const page = pageAlertsFeed(list, ALERTS_PAGE_SIZE);
    assert(page.visible.length === 10 && page.hiddenCount === 4, `page ${page.visible.length}/${page.hiddenCount}`);
    assert(page.visible[0].id === '4' && page.visible[9].id === '13', 'initial page is the newest tail');
}

{
    assert(sanitizeAlertImageUrl('/images/alerts/fare.png') === '/images/alerts/fare.png', 'same-origin poster path');
    assert(sanitizeAlertImageUrl('/images/alerts/fare.png?x=1') === '/images/alerts/fare.png', 'query stripped');
    assert(sanitizeAlertImageUrl('/images/network-map.png') === null, 'non-alerts folder blocked');
    assert(sanitizeAlertImageUrl('/images/schedules/wc/wc-southern-weekday-inbound-2026-02-02.jpg') === '/images/schedules/wc/wc-southern-weekday-inbound-2026-02-02.jpg', 'schedule sheet path allowed');
    assert(sanitizeAlertImageUrl('/images/schedules/../alerts/x.png') === null, 'schedule traversal blocked');
    assert(sanitizeAlertImageUrl('/images/alerts/../icons/x.png') === null, 'traversal blocked');
    assert(sanitizeAlertImageUrl('https://evil.example/images/alerts/x.png') === '/images/alerts/x.png', 'host stripped, path kept if alerts');
    assert(sanitizeAlertImageUrl('https://evil.example/etc/passwd') === null, 'foreign path blocked');
    assert(sanitizeAlertImageUrl('https://evil.example/alerts/x.png') === null, 'foreign alert host blocked');
    assert(
        sanitizeAlertImageUrl('https://nexttrain-community.enock.workers.dev/alerts/img_abc.jpg') === 'https://nexttrain-community.enock.workers.dev/alerts/img_abc.jpg',
        'community worker poster URL kept'
    );
    assert(
        sanitizeAlertImageUrl('https://nexttrain-community.enock.workers.dev/alerts/img_abc.jpg?x=1') === 'https://nexttrain-community.enock.workers.dev/alerts/img_abc.jpg',
        'community worker poster query stripped'
    );
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'].map((id) => `/images/alerts/${id}.png`);
    const urls = collectNoticeImageUrls({
        imageUrl: '/images/alerts/legacy.png',
        imageUrls: [...many, '/tmp/x.png'],
    });
    assert(urls.length === 10 && urls[0] === '/images/alerts/a.png' && urls[9] === '/images/alerts/j.png', `max 10 posters ${urls.length}`);
    const legacy = collectNoticeImageUrls({ imageUrl: '/images/alerts/legacy.png' });
    assert(legacy.length === 1 && legacy[0] === '/images/alerts/legacy.png', 'legacy imageUrl fallback');
}

{
    assert(shouldForceOpen({ severity: 'critical' }), 'critical defaults to force open');
    assert(!shouldForceOpen({ severity: 'warning' }), 'warning does not auto-open');
    assert(shouldForceOpen({ severity: 'info', forcePopup: true }), 'forcePopup wins');
    assert(!shouldForceOpen({ severity: 'critical', forcePopup: false }), 'forcePopup false blocks critical');
    const pick = pickAutoOpenNotice([
        { id: 'old', severity: 'critical', postedAt: 1, _sourceKey: 'all' },
        { id: 'new', severity: 'critical', postedAt: 9, _sourceKey: 'all' },
        { id: 'warn', severity: 'warning', postedAt: 99, _sourceKey: 'all' },
    ]);
    assert(pick?.id === 'new', `auto-open newest critical, got ${pick?.id}`);
}

{
    const key = seenStorageKey({ id: '0619', _sourceKey: 'pta-kempton' });
    assert(key === 'seen_notice_pta-kempton_0619', `seen key ${key}`);
    const afterEdit = seenStorageKey({ id: '0619', _sourceKey: 'pta-kempton', postedAt: 99, message: 'edited' });
    assert(afterEdit === key, 'edit keeps the same unseen key');
}

{
    const meta = buildNoticesMeta([
        { id: 'a', severity: 'info', postedAt: 1 },
        { id: 'b', severity: 'critical', postedAt: 3 },
        { id: 'c', severity: 'warning', postedAt: 2, expiresAt: 1 },
    ]);
    assert(meta.liveCount === 2, `meta liveCount ${meta.liveCount}`);
    assert(meta.latestId === 'b' && meta.latestSeverity === 'critical', 'meta latest is newest live');
    assert(meta.latestCriticalAt === 3, 'meta critical timestamp');
}

{
    assert(ALERT_REACTION_KEYS.includes('wow') && ALERT_REACTION_KEYS.includes('sad'), 'picker includes wow/sad');
    const empty = summarizeAlertReactions({ id: '1' });
    assert(empty.length === 0, 'no chips when nobody has reacted');
    const some = summarizeAlertReactions({ reactions: { like: 2, pray: 1 } }, 'like');
    assert(some.length === 2 && some[0].key === 'like' && some[0].mine && some[0].count === 2, `summary chips ${JSON.stringify(some)}`);
    const breakdown = buildAlertReactionBreakdown({ reactions: { like: 2, pray: 1, laugh: 5 } });
    assert(breakdown.total === 8, `breakdown total ${breakdown.total}`);
    assert(breakdown.rows[0].key === 'laugh' && breakdown.rows[0].count === 5, 'breakdown sorts by count');
}

{
    const fake = (hits) => ({
        closest: (sel) => sel.split(',').map((s) => s.trim()).some((p) => hits.includes(p)) ? {} : null,
    });
    assert(!shouldIgnoreAlertLongPress(fake(['[data-alert-lightbox]', 'button'])), 'catalog poster is hold-to-react');
    assert(!shouldIgnoreAlertLongPress(fake(['[data-alert-media]'])), 'poster grid is hold-to-react');
    assert(!shouldIgnoreAlertLongPress(fake(['button[onclick*="openLightbox"]', 'button'])), 'inline lightbox photo is hold-to-react');
    assert(!shouldIgnoreAlertLongPress(fake(['[data-alert-title]'])), 'title text is hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['[data-alert-reply]', 'button'])), 'reply button is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['[data-alert-summary]', 'button'])), 'count chip is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['[data-alert-react-add]', 'button'])), 'add reaction is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['.nt-poll-vote', 'button'])), 'poll vote is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['.nt-poll'])), 'poll results panel is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['[data-poll-shell]'])), 'poll shell is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['[data-alert-video]', 'button'])), 'video play is not hold-to-react');
    assert(shouldIgnoreAlertLongPress(fake(['a'])), 'links are not hold-to-react');
    assert(shouldIgnoreAlertLongPress(null), 'missing target ignored');
}

{
    const splitField = splitAlertTitleAndBody('<p>Body only</p>', 'Sinkhole update');
    assert(splitField.title === 'Sinkhole update' && splitField.body === '<p>Body only</p>', 'explicit title wins');
    const splitH3 = splitAlertTitleAndBody('<h3>Weekend service</h3><p>Trains resume Monday.</p>');
    assert(splitH3.title === 'Weekend service' && splitH3.body.includes('Trains resume'), `heading title ${splitH3.title}`);
    const noTitle = splitAlertTitleAndBody('<p>Just a notice</p>');
    assert(!noTitle.title && noTitle.body.includes('Just a notice'), 'no title when none provided');

    const hoisted = hoistAlertImagesFromHtml('Hello<br><img src="/images/alerts/fare.png" alt="x"><p>After</p>');
    assert(hoisted.urls[0] === '/images/alerts/fare.png' && !hoisted.body.includes('<img'), `hoist imgs ${hoisted.body}`);

    const imgur = 'https://i.imgur.com/abcdEFG.png';
    assert(sanitizeInlineAlertImageUrl(imgur) === imgur, 'public image file allowed');
    assert(sanitizeInlineAlertImageUrl('https://evil.example/x.html') === null, 'foreign page blocked');
    assert(sanitizeInlineAlertImageUrl('https://192.168.1.8/x.png') === null, 'private image host blocked');
    const internetLaid = layoutAlertPost({ message: `<p>Poster</p><img src="${imgur}">` });
    assert(internetLaid.imageUrls[0] === imgur, 'internet image file is shown on the alert');
    assert(LEGACY_ALERT_IMAGE_MAX === 4, 'installed phones show four photos');
    const eight = alertPosterGridPlan(8);
    assert(eight.shown === 4 && eight.extra === 4 && eight.moreOn === 3, 'eight pictures show four tiles and +4');
    const four = alertPosterGridPlan(4);
    assert(four.shown === 4 && four.extra === 0 && four.moreOn === -1, 'four pictures have no more count');
    const three = alertPosterGridPlan(3);
    assert(three.shown === 3 && three.layout === 'triple' && three.extra === 0, 'three pictures use the WhatsApp triple album');
    assert(alertPosterGridClass(1) === 'grid grid-cols-1', 'one picture stays full width');
    assert(alertPosterGridClass(3).includes('grid-cols-2'), 'three pictures still use two columns, with the last tile across');
    const channelJs = readFileSync(new URL('../src/lib/alerts-channel.js', import.meta.url), 'utf8');
    assert(channelJs.includes('nt-alert-more') && channelJs.includes('alertPosterGridPlan'), 'the fourth tile shows how many pictures are still hidden');
    assert(channelJs.includes("plan.layout === 'triple'") && channelJs.includes('col-span-2'), 'the third picture spans the bottom of the album');
    const workerPhotos = [1, 2, 3, 4].map((n) => `https://nexttrain-community.enock.workers.dev/alerts/img_${n}.jpg`);
    const postersOnly = { message: '<p>Delays on the line.</p>', imageUrls: workerPhotos, imageUrl: null };
    assert(legacyInstalledAlertImages(postersOnly).length === 0, 'installed phones drop worker addresses stored only as posters');
    const shaped = noticeForInstalledPhones(postersOnly);
    const seenByInstalled = legacyInstalledAlertImages(shaped);
    assert(seenByInstalled.length === 4, `installed phones show all four photos, got ${seenByInstalled.length}`);
    assert(seenByInstalled.every((url, i) => url === workerPhotos[i]), `installed photo order ${seenByInstalled.join(',')}`);
    assert(seenByInstalled.every((url) => !url.includes('token=')), 'photo address has no token');
    const current = layoutAlertPost(shaped);
    assert(current.imageUrls.length === 4 && current.imageUrls.every((url, i) => url === workerPhotos[i]), 'current phones show each photo once');
    assert(!current.body.includes('<img'), 'current phones lift the photos out of the text');
    const withSheet = noticeForInstalledPhones({
        message: '<p>Delays on the line.</p>',
        imageUrls: ['/images/alerts/fare.png', ...workerPhotos],
    });
    const mixedInstalled = legacyInstalledAlertImages(withSheet);
    assert(mixedInstalled.length === 4 && mixedInstalled.every((url) => url.includes('/alerts/img_')), `uploaded photos keep the four installed slots ${mixedInstalled.join(',')}`);
    const mixedCurrent = layoutAlertPost(withSheet);
    assert(mixedCurrent.imageUrls.includes('/images/alerts/fare.png') && mixedCurrent.imageUrls.length === 5, 'current phones still show the catalog sheet');
    const catalogOnly = noticeForInstalledPhones({ message: '<p>Fare</p>', imageUrls: ['/images/alerts/fare.png'] });
    assert(catalogOnly.message === '<p>Fare</p>' && catalogOnly.imageUrls[0] === '/images/alerts/fare.png', 'catalog poster stays on imageUrls');
    assert(legacyInstalledAlertImages(catalogOnly)[0] === '/images/alerts/fare.png', 'installed phones still show a catalog poster');
    const adminJs = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
    assert(adminJs.includes('noticeForInstalledPhones'), 'posting shapes the notice for installed phones');
    assert(adminJs.includes('bindComposerThumbReorder') && adminJs.includes('commitComposerThumbOrder'), 'alert thumbnails reorder on a pointer drag');
    assert(adminJs.includes('accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" multiple'), 'Media can take several files in one pick');
    assert(adminJs.includes('id="alert-poster-upload" accept="image/jpeg,image/png,image/webp,image/gif" multiple'), 'poster upload can take several photos');
    assert(!messageWithLegacyAlertImages('<p>Hi</p>', ['/images/alerts/fare.png']).includes('<img'), 'catalog path is not copied into the text');
    assert(sanitizeInlineAlertImageUrl('https://firebasestorage.googleapis.com/v0/b/app/o/x.png') === 'https://firebasestorage.googleapis.com/v0/b/app/o/x.png', 'firebase storage allowed');
    assert(sanitizeInlineAlertImageUrl('https://user:pass@firebasestorage.googleapis.com/v0/b/app/o/x.png') === null, 'storage URL with credentials blocked');

    const laid = layoutAlertPost({
        title: 'Service recovery',
        message: '<h3>Ignored heading</h3><p>Trains are back.</p>',
        imageUrls: ['/images/alerts/train.png'],
    });
    assert(laid.title === 'Service recovery', `layout title ${laid.title}`);
    assert(laid.imageUrls[0] === '/images/alerts/train.png', `layout image ${laid.imageUrls}`);
    assert(laid.body.includes('Trains are back') && !laid.body.includes('Ignored heading'), `layout body ${laid.body}`);

    const inlineLaid = layoutAlertPost({
        message: '<h3>Good news</h3><button type="button"><img src="https://firebasestorage.googleapis.com/v0/b/app/o/x.png"></button><p>Resume Monday.</p>',
    });
    assert(inlineLaid.title === 'Good news', 'inline heading becomes title');
    assert(inlineLaid.imageUrls[0].includes('firebasestorage.googleapis.com'), 'inline img hoisted');
    assert(inlineLaid.body.includes('Resume Monday') && !inlineLaid.body.includes('<img'), 'text stays below image');

    const kept = layoutAlertPost({
        message: '<p>All thanks to the UCV</p><img alt="" src="blob:https://nexttrain.co.za/abc" data-nt-src="https://i.ibb.co/hR3kQ1p/ucv.png">',
    });
    assert(kept.imageUrls.includes('https://i.ibb.co/hR3kQ1p/ucv.png'), 'composer image address survives a blob src');
    assert(!kept.imageUrls.includes('blob:https://nexttrain.co.za/abc'), 'blob src is not shown');
    assert(kept.body.includes('All thanks to the UCV') && !kept.body.includes('<img'), 'caption stays when the image is hoisted');

    const clip = 'https://cdn.example.com/briefing/ucv-update.mp4';
    assert(sanitizeAlertVideoUrl(clip) === clip, 'public mp4 allowed');
    assert(sanitizeAlertVideoUrl('https://youtu.be/dQw4w9wg') === null, 'a short YouTube id is not a video');
    const watch = 'https://youtu.be/dQw4w9WgXcQ';
    assert(sanitizeAlertVideoUrl(watch) === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'YouTube watch page is a video');
    assert(alertVideoPosterUrl(watch) === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', 'YouTube preview is the still picture');
    assert(!alertVideoEmbedUrl(watch).includes('autoplay'), 'YouTube player does not autoplay');
    const ytLaid = layoutAlertPost({ message: `<p>Watch ${watch} today.</p>` });
    assert(ytLaid.videoUrls[0] === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'YouTube link is lifted onto the alert');
    assert(!ytLaid.body.includes('youtu.be'), 'YouTube address is not left as a plain link');
    const ytHtml = renderAlertVideoMarkup(ytLaid.videoUrls);
    assert(ytHtml.includes('src="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"'), 'YouTube card loads the preview picture');
    assert(!/<iframe\b/i.test(ytHtml), 'YouTube card does not load the player');
    assert(ytHtml.includes('data-alert-video-play-chip'), 'Play video is the chip, so the still can open full view');
    assert(sanitizeAlertVideoUrl('https://vimeo.com/76979871') === 'https://vimeo.com/76979871', 'Vimeo page is a video');
    const vimeoHtml = renderAlertVideoMarkup(['https://vimeo.com/76979871']);
    assert(vimeoHtml.includes('data-alert-video-poster-pending'), 'Vimeo card asks for its preview picture');
    assert(!/<iframe\b/i.test(vimeoHtml), 'Vimeo card does not load the player');
    assert(sanitizeAlertVideoUrl('http://cdn.example.com/a.mp4') === null, 'plain http video blocked');
    assert(sanitizeAlertVideoUrl('https://192.168.1.8/a.mp4') === null, 'private video host blocked');
    const withVideo = layoutAlertPost({
        message: `<p>Watch the briefing ${clip} today.</p>`,
        ctaUrl: clip,
        ctaText: 'Watch',
    });
    assert(withVideo.videoUrls[0] === clip, 'video link is lifted onto the alert');
    assert(!withVideo.body.includes(clip), 'video address is not left in the text');
    assert(!withVideo.imageUrls.includes(clip), 'video is not treated as a poster');
    const videoHtml = renderAlertVideoMarkup(withVideo.videoUrls);
    assert(videoHtml.includes('preload="none"'), 'video does not preload');
    assert(!/autoplay/i.test(videoHtml), 'video markup does not autoplay');
    assert(!/<video\b[^>]*\ssrc=/i.test(videoHtml), 'player has no address until play');
    assert(videoHtml.includes('data-alert-video-src="https://cdn.example.com/briefing/ucv-update.mp4"'), 'play control keeps the address');
    const pdf = 'https://nexttrain.co.za/images/alerts/notice.pdf';
    assert(sanitizeAlertPdfUrl(pdf) === pdf, 'a Next Train PDF is allowed');
    assert(sanitizeAlertPdfUrl('https://evil.example/notice.pdf') === null, 'a PDF on another host is refused');
    assert(sanitizeAlertPdfUrl('http://nexttrain.co.za/images/alerts/notice.pdf') === null, 'a plain http PDF is refused');
    const withPdf = layoutAlertPost({
        message: `<p>Read the notice ${pdf} today.</p>`,
        imageUrls: [pdf],
    });
    assert(withPdf.pdfUrls[0] === pdf, 'PDF is lifted onto the alert');
    assert(!withPdf.imageUrls.includes(pdf), 'PDF is not treated as a poster');
    assert(!withPdf.body.includes(pdf), 'PDF address is not left in the text');
    const pdfHtml = renderAlertPdfMarkup(withPdf.pdfUrls);
    assert(pdfHtml.includes('data-alert-pdf='), 'PDF control keeps the address for a tap');
    assert(pdfHtml.includes('Open PDF'), 'PDF control is labeled Open PDF');
    assert(!/<a\b/i.test(pdfHtml), 'PDF control is not a link');
    assert(!/download/i.test(pdfHtml), 'PDF control does not download on its own');
    assert(preferSavedPosterSrc('blob:poster', 'https://i.ibb.co/x.png', 'https://i.ibb.co/x.png') === 'blob:poster', 'full view reuses the saved poster');
    assert(imageMimeForUrl('https://i.ibb.co/hR3kQ1p/ucv.png') === 'image/png', 'saved poster keeps a png type');
    const cacheSrc = readFileSync(new URL('../src/lib/alert-image-cache.js', import.meta.url), 'utf8');
    assert(cacheSrc.includes("mode: 'no-cors'"), 'posters are saved when the host blocks script fetches');
    const uiSrc = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(uiSrc.includes('Loading picture'), 'full view says the picture is still loading');
    assert(uiSrc.includes('Could not load this picture'), 'full view says when the picture failed');
}

{
    const kemptonKeys = noticeScopeKeys('GP', 'pta-kempton');
    assert(kemptonKeys.includes('pta-kempton') && kemptonKeys.includes('all_GP'), 'Kempton union is route ∪ region ∪ all');
    assert(!kemptonKeys.includes('pta-irene'), 'Kempton pin does not inherit Irene');
}

{
    const dup = mergeUnionNotices([
        [{ id: 'same', message: 'gp copy', postedAt: 1, _sourceKey: 'all_GP' }],
        [{ id: 'same', message: 'kempton copy', postedAt: 1, _sourceKey: 'pta-kempton' }],
        [{ id: 'other', message: 'network', postedAt: 2, _sourceKey: 'all' }],
    ]);
    assert(dup.length === 2, `same-id union collapses to one card, got ${dup.length}`);
    const kept = dup.find((n) => n.id === 'same');
    assert(kept && kept._sourceKey === 'pta-kempton', `same-id prefers route source, got ${kept?._sourceKey}`);
}

{
    const { readFileSync } = await import('node:fs');
    const { applyAlertSignoff, stripAlertComposeSignoff } = await import('../src/lib/alert-signoff.js');
    const replaced = applyAlertSignoff('<p>Please take note of this</p><br><span class="opacity-75">- Next Train Ops</span>', 'Enock');
    assert(replaced.includes('- Enock') && !replaced.includes('Next Train Ops'), `updating sign-off replaces the old name ${replaced}`);
    const keptFormat = applyAlertSignoff('<p>Delays <span class="font-bold">today</span></p>', 'Thandeka');
    assert(keptFormat.includes('font-bold') && keptFormat.includes('- Thandeka'), `a formatting span stays and the new name is added ${keptFormat}`);
    const custom = applyAlertSignoff('<p>Hello</p><br><br><span>- Enock</span>', 'Station desk');
    assert(custom.includes('- Station desk') && !custom.includes('Enock'), `custom sign-off replaces Enock ${custom}`);
    assert(stripAlertComposeSignoff('<p>Hello <span>there</span></p>') === '<p>Hello <span>there</span></p>', 'a span that is not a sign-off stays');
    const adminJs = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
    assert(adminJs.includes('value="Thandeka"') && adminJs.includes('value="custom"'), 'sign-off is a list with Thandeka and a custom name');
    assert(adminJs.includes('ntAlertSignoff?.apply'), 'compose replaces an existing sign-off');
    assert(!adminJs.includes('!/<span[^>]*>.*?<\\/span>\\s*$/'), 'compose no longer skips a message that already ends in a span');

    const stripped = stripAlertSignoffHtml('<p>Please take note of this</p><br><span class="opacity-75">- Next Train Ops</span>');
    assert(stripped.includes('Please take note') && !stripped.includes('Next Train Ops'), `signoff stripped from html ${stripped}`);
    assert(noticeScopeLabel('all_GP') === 'Gauteng', `scope all_GP ${noticeScopeLabel('all_GP')}`);
    assert(noticeScopeLabel('all') === 'Network', 'scope all is Network');
    const signed = layoutAlertPost({
        title: 'Advisory',
        message: '<p>Trains resume Monday.</p><br><span>- Next Train Ops</span>',
    });
    assert(signed.body.includes('Trains resume') && !signed.body.includes('Next Train Ops'), `layout body drops signoff ${signed.body}`);
}

{
    const { readFileSync } = await import('node:fs');
    const channel = readFileSync(new URL('../src/components/AlertsChannel.astro', import.meta.url), 'utf8');
    assert(!channel.includes('id="alerts-channel-close"'), 'alerts header has no close X');
    assert(channel.includes('id="alerts-channel-back"'), 'alerts header keeps the back arrow');
    assert(channel.includes('>Close</button>'), 'footer Close stays labeled Close');
    assert(channel.includes('id="alerts-channel-wallpaper"'), 'alerts wallpaper sits behind the feed');
    assert(channel.includes('id="alerts-channel-footer-close"'), 'alerts has a bottom Close');
    assert(channel.includes('When Next Train posts a notice for your region or route, it will show up here.'), 'empty-state copy');
    assert(!channel.includes('When PRASA or Next Train'), 'empty-state no longer mentions PRASA');
    assert(channel.includes('bg-slate-200 dark:bg-gray-950'), 'channel background contrasts with white cards');
    assert(channel.includes('h-full w-full'), 'alerts sheet fills the screen');
    const sheetOpen = channel.match(/<div id="alerts-channel"[^>]*>/);
    assert(sheetOpen && !sheetOpen[0].includes('items-center'), 'alerts sheet is not a centered card');
    assert(channel.includes('id="alert-delete-modal"'), 'alert delete uses the in-app confirm');
    assert(channel.includes('id="alert-delete-cancel"') && channel.includes('id="alert-delete-confirm"'), 'alert delete confirm has Cancel and Delete');
    assert(channel.includes('Everyone stops seeing it.'), 'alert delete says what happens');

    const js = readFileSync(new URL('../src/lib/alerts-channel.js', import.meta.url), 'utf8');
    assert(js.includes('scopedLiveNotices'), 'feed filters to the current route union');
    assert(js.includes('useNoticeScope'), 'SEO pages can pin a route or region union');
    assert(js.includes('scopeKeyOverride'), 'pinned scope keeps corridor route buckets');
    const { useNoticeScope, scopedLiveNotices, clearNoticeScopeOverride, sharedAlertRegion } = await import('../src/lib/alerts-channel.js');
    assert(js.includes('beginSharedAlertSheet'), 'a shared alert from another region opens that region in the sheet');
    assert(js.includes('endSharedAlertSheet'), 'closing the sheet drops the temporary region');
    assert(js.includes('sharedAlertSheetOpen'), 'a board refresh does not replace the shared sheet');
    assert(!js.includes('beginSharedAlertSheet') || !/function beginSharedAlertSheet[\s\S]{0,700}\$userRegion\.set/.test(js), 'the shared sheet does not change the saved region');
    assert(sharedAlertRegion('all_KZN')?.region === 'KZN' && sharedAlertRegion('all_KZN')?.routeId === '', 'all_KZN is the KwaZulu-Natal sheet');
    assert(sharedAlertRegion('kzn-umlazi')?.region === 'KZN' && sharedAlertRegion('kzn-umlazi')?.routeId === 'kzn-umlazi', 'a route link uses that route region');
    assert(sharedAlertRegion('all') === null, 'a global notice stays on the board already open');
    const keys = useNoticeScope('WC', ['ct-bellv', 'ct-strnd', 'not-a-route']);
    assert(keys.includes('all') && keys.includes('all_WC') && keys.includes('ct-bellv') && keys.includes('ct-strnd'), `seo scope keys ${keys.join(',')}`);
    assert(!keys.includes('not-a-route'), 'unknown route ids stay out of the union');
    const kept = scopedLiveNotices([
        { id: '1', _sourceKey: 'ct-strnd' },
        { id: '2', _sourceKey: 'pta-pien' },
        { id: '3', _sourceKey: 'all_WC' },
    ]);
    assert(kept.length === 2 && kept.every((n) => n._sourceKey !== 'pta-pien'), 'override keeps this page only');
    clearNoticeScopeOverride();
    const layout = readFileSync(new URL('../src/layouts/ContentLayout.astro', import.meta.url), 'utf8');
    const header = readFileSync(new URL('../src/components/SeoPageHeader.astro', import.meta.url), 'utf8');
    const seoAlerts = readFileSync(new URL('../src/components/SeoAlerts.astro', import.meta.url), 'utf8');
    assert(layout.includes('SeoAlerts') && layout.includes('seoRegion &&'), 'content pages with a region mount the alerts sheet');
    assert(header.includes('id="notice-bell"'), 'SEO header has the alerts bell');
    assert(seoAlerts.includes('closeSmoothModal') && seoAlerts.includes('__ntAlertsParkHome'), 'SEO Close still parks via history');
    assert(!seoAlerts.includes('switchTab'), 'SEO alerts must not rewrite the page into the app shell');
    assert(js.includes('noticeScopeKeys(region, routeId'), 'scoped notices use union keys');
    assert(js.includes('alerts-channel-footer-close'), 'footer Close is bound');
    assert(js.includes('nt-alert-signoff'), 'card has signature class');
    assert(js.includes('nt-alert-poster-loading'), 'poster box has a loading overlay');
    assert(js.includes('hydrateAlertPosterImages'), 'posters hydrate after feed paint');
    assert(js.includes('if (img.naturalWidth > 0) reveal()'), 'poster reveals once the picture has pixels');
    assert(js.includes("data-alert-ready"), 'poster click waits until the image is ready');
    assert(js.includes('data-alert-object-url'), 'decoded poster keeps an object URL for full view');
    assert(js.includes('showing === originalSrc'), 'a different poster cannot replace the open full view');
    assert(js.includes('window.openLightbox(src, lightbox)'), 'feed tap passes the loaded poster into full view');
    assert(!js.includes('setTimeout(resolve, 2500)'), 'poster decode is not raced against a timeout');
    assert(js.includes("setAttribute('fetchpriority', 'high')"), 'poster img asks for high fetch priority');
    assert(js.includes('watchAlertPosterHydration'), 'poster hydrate survives innerHTML rewrites');
    assert(js.includes('pointer-events-none'), 'loading overlay does not steal hold-to-react');
    assert(!js.includes('onclick='), 'alert posters must not use inline onclick');
    assert(js.includes('nt-alert-chip'), 'card has severity chip class');
    assert(js.includes('nt-alert-strip flex items-center justify-between gap-2 px-3 py-1'), 'Ops/INFO strip is a single compact row');
    assert(js.includes('nt-alert-strip-info'), 'info strip uses the blue severity class');
    assert(js.includes("emoji: ''") && js.includes("label: 'Info'"), 'info chip is the word Info');
    assert(!js.includes('🔵'), 'info chip does not lead with the blue emoji');
    assert(!js.includes('nt-alert-strip flex items-start justify-between gap-2 px-4 py-2.5'), 'Ops/INFO strip dropped the taller py-2.5 padding');
    assert(js.includes('nt-alert-time'), 'card has posted timestamp class');
    assert(js.indexOf('nt-alert-signoff') < js.indexOf('nt-alert-chip'), 'signature precedes chip in template');
    assert(js.indexOf('nt-alert-time') < js.indexOf('nt-alert-reply'), 'timestamp precedes Reply');
    assert(js.includes('nt-alert-card-footer'), 'alert card has a dedicated footer');
    assert(js.includes('nt-alert-meta-row'), 'source and time share a meta row');
    assert(js.includes('nt-alert-action-row'), 'reactions and Reply share an action row');
    assert(js.indexOf('nt-alert-meta-row') < js.indexOf('nt-alert-action-row'), 'source/time sit above reactions/Reply');
    assert(js.includes("renderReactionsHtml(notice, { compact: true })"), 'footer reactions omit the leftover mt-2 gap');
    assert(js.includes('data-alert-react-add'), 'empty reactions show an add control');
    assert(js.includes('nt-alert-react-hang'), 'existing reactions hang off the card');
    assert(js.includes("closest?.('[data-alert-react-add]')"), 'the plus opens the reaction row');
    assert(js.includes('📰</span>Source:'), 'source label includes the requested newspaper prefix');
    assert(js.includes('nt-alert-action-meta'), 'admin route/views share the roomier Reply row');
    const hub = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
    assert(js.includes('hydratePollResults(feed)'), 'poll results hydrate after feed paint');
    assert(js.includes('hydrateLinkPreviews(feed, REPLY_WORKER_URL)'), 'alert cards load a link preview in place');
    assert(hub.includes('if (pollEl) hydratePollResults(pollEl)'), 'a quoted alert preview loads poll counts');
    assert(hub.includes('linkPreviewMarkup(notice)'), 'the notice modal reserves a link card');
    const titleAt = js.indexOf('${titleHtml}');
    const mediaAt = js.indexOf('${mediaHtml}');
    const previewAt = js.indexOf('${linkPreviewMarkup(notice)}');
    const bodyAt = js.indexOf('${bodyHtml}');
    assert(titleAt >= 0 && titleAt < mediaAt && mediaAt < previewAt && previewAt < bodyAt, 'alert card is title, image, link preview, then body');
    assert(hub.includes('${titleHtml}${mediaHtml}${linkPreviewMarkup(notice)}${formattedMsg}'), 'notice modal is title, image, link preview, then body');
    assert(hub.includes('renderAlertVideoMarkup(layout.videoUrls, videoPosterMap(notice?.linkPreview, layout.videoUrls))'), 'notice modal paints the video preview card');
    assert(hub.includes('hydrateAlertPosterImages(content)'), 'notice modal binds Play video after paint');
    assert(js.includes('}, 400);') && !js.includes('}, 480)'), 'alert hold is 400ms');
    assert(linkPreviewMarkup({
        suppressLinkPreview: true,
        linkPreview: { url: 'https://nexttrain.co.za', title: 'Next Train', site: 'nexttrain.co.za' },
        message: 'https://nexttrain.co.za',
    }) === '', 'a cleared preview stays hidden');
    assert(firstHttpUrl({ title: 'See www.nexttrain.co.za today' }) === 'https://www.nexttrain.co.za/', 'a www title is a url');
    const many = linkPreviewMarkup({
        message: 'See https://nexttrain.co.za/guide.html and https://www.prasa.com/ today.',
    });
    assert((many.match(/data-link-preview-url=/g) || []).length === 2, 'every url in an alert is crawled');
    const communityPreview = linkPreviewMarkup({
        message: 'See https://nexttrain.co.za/og/c/jhb-germiston/cp_mwn84zjm_4cze9f',
    });
    assert(communityPreview.includes('nt-community-share-card'), 'a community message link in an alert is a text card');
    assert(communityPreview.includes('data-community-share-post="cp_mwn84zjm_4cze9f"'), 'the alert card keeps the message id');
    assert(!communityPreview.includes('nt-link-preview-media'), 'a community message preview does not use a picture');
    assert(!communityPreview.includes('data-link-preview-url='), 'a community message link is not crawled as a page preview');
    const whatsapp = linkPreviewMarkup({
        linkPreview: {
            url: 'https://www.whatsapp.com/channel/0029VaExample',
            title: 'Metrorail Region Updates',
            description: 'Our commuter safety is important.',
            site: 'whatsapp.com',
        },
        sourceUrl: 'https://whatsapp.com/channel/0029VaExample',
        message: 'Update https://whatsapp.com/channel/0029VaExample/',
    });
    assert((whatsapp.match(/data-link-preview-state=/g) || []).length === 1, 'www and bare host are one preview');
    const whatsappStatus = linkPreviewMarkup({
        linkPreview: {
            url: 'https://www.whatsapp.com/channel/0029Vao04EvLo4hldLZIPz3P',
            title: 'Metrorail KZN',
            description: 'Channel',
            image: 'https://example.com/thetha.png',
            site: 'whatsapp.com',
        },
        message: 'https://whatsapp.com/channel_status/0029Vao04EvLo4hldLZIPz3P/110',
    });
    assert((whatsappStatus.match(/data-link-preview-state=/g) || []).length === 1, 'a WhatsApp status link and its channel card are one preview');
    const decoded = linkPreviewMarkup({
        linkPreview: {
            url: 'https://whatsapp.com/channel/0029VaExample',
            title: 'Tshwane Metro Train Commuters',
            description: 'Channel &#x2022; 277 followers',
            image: 'https://example.com/logo.png',
            site: 'whatsapp.com',
        },
    });
    assert(decoded.includes('Channel • 277 followers'), 'hex entities in a link card decode');
    assert(decoded.includes('nt-link-preview-media'), 'a ready link card keeps the picture frame');
    const keptOther = linkPreviewMarkup({
        suppressedPreviewUrls: ['https://whatsapp.com/channel/0029VaExample'],
        linkPreview: {
            url: 'https://www.whatsapp.com/channel/0029VaExample',
            title: 'Metrorail Region Updates',
            description: 'Our commuter safety is important.',
            site: 'whatsapp.com',
        },
        message: 'Also https://example.com/service-update',
    });
    assert(!/whatsapp\.com\/channel/i.test(keptOther), 'a dismissed url stays off the preview');
    assert((keptOther.match(/data-link-preview-url=/g) || []).length === 1, 'removing one url leaves the other');
    const adminJs = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
    assert(adminJs.includes('armPreviewLinkDismiss'), 'admin preview puts an X on each link card');
    const tiktok = 'https://www.tiktok.com/@metrorail/video/1234567890123456789';
    assert(sanitizeAlertVideoUrl(tiktok) === tiktok, 'a TikTok video is a video, not only YouTube');
    const fb = 'https://www.facebook.com/watch/?v=123456789012345';
    assert(alertVideoKind(fb) === 'page', 'a Facebook watch link is a video page');
    const fbShare = 'https://www.facebook.com/share/v/abc123XYZ/';
    assert(alertVideoKind(fbShare) === 'page', 'a Facebook share video is a video page');
    const cleanShare = sanitizeAlertVideoUrl(fbShare);
    const posted = renderAlertVideoMarkup([fbShare], { [cleanShare]: 'https://example.com/thumb.jpg' });
    assert(posted.includes('https://example.com/thumb.jpg'), 'a stored preview picture is the video poster');
    assert(!posted.includes('data-alert-video-poster-pending'), 'a stored picture is not fetched again');
    assert(renderAlertVideoMarkup([fbShare]).includes('>Facebook<'), 'a Facebook video without a picture names the site');
    const mapped = videoPosterMap({ url: fbShare, image: 'https://example.com/thumb.jpg' }, [fbShare]);
    assert(mapped && mapped[cleanShare] === 'https://example.com/thumb.jpg', 'the saved preview is used only for that video');
    const pageHtml = renderAlertVideoMarkup([fb]);
    assert(pageHtml.includes('data-alert-video-poster-pending'), 'a non-YouTube video asks the crawler for its picture');
    assert(pageHtml.includes('data-alert-video-kind="page"'), 'the card remembers it is a page video');
    assert(hub.includes('min-h-[8rem]') && hub.includes('referrerpolicy="no-referrer"'), 'alert preview keeps a visible image and does not send a hotlink referrer');
    assert(js.includes('buildPollShellHtml'), 'feed uses the shared poll shell');
    assert(js.includes('feed.dataset.ntAlertsSig'), 'alerts skip innerHTML rewrite when the feed is unchanged');
    assert(hub.includes('paintPollShellsAfterVote'), 'a vote paints every poll shell for that notice');
    assert(hub.includes('toggleAlertPinned'), 'notice modal can pin any live alert');
    assert(hub.includes('nt-notice-admin'), 'signed-in admin gets pin and poll-count on the notice modal');
    assert(js.includes('ntPosterRevealed'), 'decoded posters skip the blob URL swap');
    assert(hub.includes('inboxMediaFromHtml'), 'commuter inbox reuses alerts image hoist');
    assert(hub.includes('hydrateAlertPosterImages(host)'), 'commuter inbox hydrates posters');
    assert(hub.includes("returnModalId !== 'alerts-channel'"), 'Reply does not park the alerts channel');
    assert(hub.includes('$currentRouteId.subscribe'), 'route swaps refetch notices');
    assert(hub.includes('paintAlertsForCurrentRoute'), 'open alerts drop the previous route immediately');
    assert(hub.includes('noticesPromise'), 'notice fetch does not wait on inbox');
    const ui = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(hub.includes('whenIdleForAutoNotices(() => {'), 'force-open Alerts waits until the phone has settled and gone idle');
    assert(ui.includes('isSettledForAutoNotices'), 'auto-open home notices require settled updates and ads');
    const stability = readFileSync(new URL('../src/lib/session-stability.js', import.meta.url), 'utf8');
    assert(stability.includes('isAdInjectionPending'), 'auto-open reads in-flight ad inject without changing ads');
    assert(stability.includes('isForcedUpdatePending'), 'auto-open waits for a pending force-update');
    assert(stability.includes('nt-ads-entering'), 'ad-inject wait uses the existing entering class');
    assert(!stability.includes('clever-ads.js'), 'session-stability does not import ad injection code');
    assert(ui.includes("modalId === 'alerts-channel'"), 'alerts Close fades before popping history');
    assert(ui.includes('cancelPendingGridOpenFromUi'), 'leaving the board cancels a pending timetable open');
    assert(ui.includes('resolveLightboxDisplaySrc'), 'alert full view reuses the feed poster bitmap');
    assert(ui.includes('poster.currentSrc'), 'full view prefers the already-decoded feed currentSrc');
    assert(!ui.includes('toDataURL'), 'full view does not re-encode the poster on the main thread');
    assert(!ui.includes('snapshotDecodedImage'), 'full view does not snapshot via canvas');
    assert(ui.includes('alert-image-lightbox-stage'), 'alert full view pinch is isolated to the image stage');
    assert(ui.includes('lbDismissY') && ui.includes('closeLightbox()'), 'a downward swipe closes the image preview');
    assert(ui.includes('collectChannelSlides') && ui.includes('[data-alert-lightbox], [data-alert-video]'), 'full view walks posters and video previews on the channel');
    assert(ui.includes('if (index < 0 || index >= lbSlides.length) return'), 'full view moves one picture at a time and does not wrap');
    assert(ui.includes('alert-image-lightbox-strip') && ui.includes('primeLightboxNeighbors'), 'a sideways swipe already has the next picture in the stage');
    assert(ui.includes('adoptLightboxNeighbor'), 'settling a swipe keeps the picture that was already on screen');
    assert(ui.includes('videoPreviewStill') && !ui.includes('alertVideoEmbedUrl'), 'a swiped video stays on its preview still');
    assert(js.includes("!e.target.closest?.('[data-alert-video-play-chip]')"), 'tapping the preview still opens full view');
    assert(js.includes('window.openLightbox(\'\', host)'), 'the preview still opens without starting playback');
    assert(ui.includes('zoomLightboxAt') && ui.includes('LB_ZOOM'), 'a double tap zooms the image preview');
    assert(ui.includes('lbTouchZoomUntil'), 'a touch double tap is not undone by the following click');
    assert(ui.includes('function lightboxFrameSize'), 'image zoom clamps to the picture, not the empty stage');
    assert(ui.includes("new CustomEvent('nt-alert-lightbox'"), 'opening the preview names the notice');
    assert(js.includes('alert-image-lightbox-react'), 'the image preview has a reaction row');
    assert(js.includes("const LIGHTBOX_BAR_REACTIONS = ['love', 'pray', 'laugh']"), 'the image preview shows a few reactions');
    assert(js.includes('alert-image-lightbox-reply'), 'the image preview has a reply bar');
    assert(js.includes('submitAdvisoryReplyFromLightbox'), 'a photo reply sends without closing the picture first');
    assert(js.includes('setLightboxComposing'), 'focusing the photo reply keeps the picture up');
    assert(!js.includes('function openLightboxReply'), 'tapping the photo reply does not close the picture');
    const plannerModals = readFileSync(new URL('../src/components/PlannerModals.astro', import.meta.url), 'utf8');
    assert(plannerModals.includes('id="alert-image-lightbox-react"'), 'the preview dock is in the page');
    assert(plannerModals.includes('id="alert-image-lightbox-reply"'), 'the preview reply bar is in the page');
    assert(plannerModals.includes('id="alert-image-lightbox-reply" type="text"'), 'the photo reply is a text field');
    assert(plannerModals.includes('placeholder="Reply"'), 'the photo reply field invites a reply');
    assert(js.includes('data-lightbox-react'), 'preview reactions use the same keys as the feed');
    assert(!/class="[^"]*nt-alert-reply[^"]*\bw-full\b/.test(js), 'Reply is not a full-width button');
    assert(!/class="[^"]*\bw-full\b[^"]*nt-alert-reply/.test(js), 'Reply does not pick up w-full from a twin CTA');

    const appearance = readFileSync(new URL('../src/styles/appearance.css', import.meta.url), 'utf8');
    assert(appearance.includes('#alert-image-lightbox-next { left: 100%; }'), 'the next picture sits one stage width off to the side');
    assert(appearance.includes('background-color: #e7eef8 !important;'), 'admin text fields use a fill that is not the hub page');
    assert(appearance.includes('background-color: #243044 !important;'), 'admin text fields stay separate in dark mode');
    assert(appearance.includes('html.nt-keyboard #alert-image-lightbox-dock'), 'the photo reply lifts with the keyboard');
    assert(appearance.includes('bottom: var(--nt-kb-h, 0px);'), 'the photo reply docks to the keyboard height');
    assert(/\.nt-poll\s*\{[\s\S]*?background:\s*color-mix/.test(appearance), 'poll well uses pack tokens');
    assert(appearance.includes('.nt-poll-row.is-mine'), 'your-vote row is a padded highlight, not a ring');
    assert(/#alerts-channel-footer-close\s*\{[\s\S]*?background-color:\s*var\(--nt-primary\)/.test(appearance), 'footer Close stays the filled --nt-primary CTA');
    assert(/#alerts-channel header\s*\{[\s\S]*?background-color:\s*var\(--nt-chrome-header\)/.test(appearance), 'alerts header uses the chrome colour, not the card surface');
    assert(/#close-timetable-footer-btn,[\s\S]*?#fare-modal-close-btn,[\s\S]*?\{[\s\S]*?color:\s*var\(--nt-primary-fg\)/.test(appearance), 'timetable, tips, and fare Close match Alerts CTA ink');
    assert(/#planner-train-sheet-fare\s*\{[\s\S]*?background-color:\s*#ffffff/.test(appearance), 'train-sheet fare chip stays white on the blue header');
    assert(readFileSync(new URL('../src/lib/planner-ui.js', import.meta.url), 'utf8').includes('nt-planner-map-btn nt-btn-tonal'), 'View trip on map is the shared tonal button');
    assert(/\.nt-btn-tonal\s*\{[\s\S]*?color:\s*var\(--nt-tonal-fg\)/.test(appearance), 'tonal buttons paint from the pack tonal ink');
    assert(/\.nt-alert-reply\s*\{[\s\S]*?color:\s*var\(--nt-primary\) !important/.test(appearance), 'Reply uses primary outline ink');
    assert(/\.nt-alert-reply\s*\{[\s\S]*?border:\s*1px solid/.test(appearance), 'Reply is an outline');
    assert(!/\.nt-alert-reply\s*\{[\s\S]*?background-color:\s*var\(--nt-primary\) !important/.test(appearance), 'Reply is not a filled primary button');
    assert(js.includes('nt-alert-source'), 'source citation uses the quiet source class');
    assert(!js.includes('nt-alert-source mt-3 text-[11px] font-semibold'), 'source dropped the chip-sized type');
    assert(!js.includes('0 views'), 'alert cards do not show a views counter');
    assert(!js.includes('/alerts/impression'), 'Alerts overlay does not POST impressions to the worker');
    assert(js.includes('formatAppTime'), 'alert stamps are time-only');
    assert(js.includes('data-alert-date-chip'), 'alerts feed inserts date chips');
    assert(js.includes("getElementById('alerts-select-delete')"), 'admin delete sits on the alerts header');
    assert(js.includes("getElementById('alert-delete-modal')"), 'alert delete opens the in-app sheet');
    assert(js.includes('await askDeleteAlert()'), 'alert delete waits for the in-app sheet');
    assert(!js.includes("window.confirm('Delete this alert for everyone?"), 'alert delete does not use the browser dialog');
    assert(js.includes("getElementById('alerts-select-pin')"), 'admin pin sits on the alerts header');
    assert(js.includes("getElementById('alerts-select-speak')") && js.includes('speakOperatorCopy'), 'an admin can listen to the alert caption from the header');
    assert(!js.includes('data-alert-pin-toggle') && !js.includes('data-alert-delete'), 'pin and delete are no longer on the reaction tray');
    assert(js.includes('Show raw counts'), 'admin can switch poll rows to raw counts');
    assert(js.includes('nt-alert-admin-menu'), 'poll counts stay on the reaction tray');
    assert(js.includes('isAdminAuthed() ? noticeScopeLabel'), 'region/scope is admin-only');
    assert(js.includes('nt-alert-pin-label">Pinned'), 'a pinned notice shows the word Pinned');
    assert(!js.includes('alerts-channel-close'), 'alerts close stays on the back arrow and footer Close');
    assert(/#alerts-channel \.nt-alert-scope\s*\{[\s\S]*?border-radius:\s*999px/.test(appearance), 'admin scope is a small tag');
    assert(!js.includes('Posted ${'), 'Posted prefix removed from alert stamps');

    const shareApp = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
    assert(shareApp.includes('Say Goodbye to Waiting'), 'Share App still has marketing sentence');

    const gridShare = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
    assert(!gridShare.includes('Check out the weekday'), 'grid share has no caption');
    assert(gridShare.includes('{ url: shareUrl }'), 'grid share is URL-only');
    assert(gridShare.includes('cancelPendingGridOpen'), 'stale timetable opens cancel when the commuter leaves the board');
    assert(gridShare.includes('shouldHonorGridOpenIntent'), 'pending timetable open checks the live board context');
    assert(gridShare.includes('gridViewEventOpen') && gridShare.includes('markFullGridClosed'), 'view_full_grid is once per open');
    assert(gridShare.includes('isSeoAppHandoff'), 'SEO Open links skip deep_link_open');

    const plannerShare = readFileSync(new URL('../src/lib/planner-ui.js', import.meta.url), 'utf8');
    assert(!plannerShare.includes('Trip Plan:'), 'planner header share has no Trip Plan caption');
    assert(!plannerShare.includes('Check details here:'), 'planner header share has no extra text');
    assert(plannerShare.includes('{ url: shareUrl }') || plannerShare.includes('{ url: shareLink }'), 'planner share payloads are URL-only');
}

{
    const { readFileSync } = await import('node:fs');
    const rules = JSON.parse(readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8')).rules;
    assert(rules.config?.features?.['.read'] === true, 'live config/features kept');
    assert(rules.config?.feature_grants?.['.read'] === true, 'live config/feature_grants kept');
    assert(!!rules.push_subscriptions, 'live push_subscriptions kept');
    assert(rules.ride_pings, 'live ride_pings kept');
    const pingWrite = String(rules.ride_pings?.$routeId?.$deviceId?.['.write'] || '');
    assert(pingWrite.includes("data.child('uid').val() === auth.uid"), 'account owner can stop the other device share');
    assert(pingWrite.includes('!newData.exists()'), 'the phone that shared can delete its ride row');
    const pingValidate = String(rules.ride_pings?.$routeId?.$deviceId?.['.validate'] || '');
    assert(pingValidate.includes('1800000'), 'ride_pings safety TTL is 30 minutes');
    assert(!pingValidate.includes('28800000'), 'ride_pings no longer allows an 8 hour write');
    assert(!pingValidate.includes('1200000'), 'ride_pings no longer caps at 20 minutes');
    assert(rules.ride_share_log, 'ride_share_log history node exists');
    assert(!rules.trains, 'no trains/ RTDB tree');
    assert(rules.notices_meta?.['.read'] === true, 'notices_meta public read');
    const emojiWrite = rules.notices?.$target?.$noticeId?.reactions?.$emoji?.['.write'] || '';
    assert(emojiWrite.includes('wow') && emojiWrite.includes('sad') && emojiWrite.includes('like'), `notice reaction write ${emojiWrite}`);
    const pollVoteWrite = String(rules.polls?.$pollId?.$voteId?.['.write'] || '');
    assert(pollVoteWrite.includes('$voteId === auth.uid'), `poll votes are keyed to uid ${pollVoteWrite}`);
    assert(pollVoteWrite.includes("child('_meta')") && pollVoteWrite.includes('closesAt'), 'closed polls reject new votes');
    assert(rules.polls?.$pollId?._meta, 'polls/{id}/_meta is a dedicated admin node');
}

{
    const {
        buildPollShellHtml,
        buildPollResultsHtml,
        tallyPollVotes,
        isPollOpen,
        withPollTiming,
        pollChoicesNeedStack,
    } = await import('../src/lib/alert-poll.js');
    const tallies = tallyPollVotes({
        a: { optionKey: 'A' },
        b: { optionKey: 'B' },
        c: { optionKey: 'A' },
        multi: { optionKey: 'A', optionKeys: 'A,C' },
        skip: 'nope',
        _meta: { closesAt: 9 },
    });
    assert(tallies.A === 3 && tallies.B === 1 && tallies.C === 1 && tallies.total === 5, `tally ${JSON.stringify(tallies)}`);

    const bars = buildPollResultsHtml({
        poll: { question: 'Keep Saturday trains?', optionA: 'Yes', optionB: 'No', optionC: 'Not sure' },
        counts: { A: 2, B: 1, C: 1, total: 4 },
        votedOption: 'A',
        includeQuestion: true,
    });
    assert(bars.includes('Keep Saturday trains?') && bars.includes('Your vote') && bars.includes('50%'), `results html ${bars}`);
    assert(bars.includes('is-mine') && bars.includes('ACTIVE POLL') && bars.includes('NEXT TRAIN'), 'voted row is marked with live poll label');
    assert(bars.indexOf('nt-poll-foot') < bars.indexOf('nt-poll-q'), 'live label sits above the results question');
    assert(!bars.includes('Live percentages'), 'old Live percentages footer is gone');
    assert(!bars.includes('(2)') && !bars.includes('(1)'), 'default results omit raw counts');

    const rawBars = buildPollResultsHtml({
        poll: { question: 'Keep Saturday trains?', optionA: 'Yes', optionB: 'No', showRawCounts: true },
        counts: { A: 2, B: 1, total: 3 },
        votedOption: 'A',
        includeQuestion: false,
    });
    assert(rawBars.includes('67% (2)') && rawBars.includes('33% (1)') && rawBars.includes('67%'), `raw counts sit in brackets next to percentages ${rawBars}`);

    const closedLabel = buildPollResultsHtml({
        poll: { question: 'Q', optionA: 'Yes', optionB: 'No', closesAt: 1 },
        counts: { A: 1, B: 0, total: 1 },
        votedOption: 'A',
        includeQuestion: false,
    });
    assert(closedLabel.includes('INACTIVE POLL') && closedLabel.includes('is-off'), `closed results use inactive label ${closedLabel}`);

    const notice = {
        id: 'poll-1',
        severity: 'info',
        poll: {
            active: true,
            showResults: true,
            question: 'Keep Saturday trains?',
            optionA: 'Yes',
            optionB: 'No',
        },
    };
    const unvoted = buildPollShellHtml(notice, { mode: 'preview' });
    assert(unvoted.includes('nt-poll-vote') && !unvoted.includes('data-poll-hydrate="1"'), 'results stay hidden until a vote');
    assert(unvoted.includes('Keep Saturday trains?') && unvoted.includes('Yes'), 'unvoted poll keeps the question and options');
    assert(unvoted.includes('ACTIVE POLL') && unvoted.includes('NEXT TRAIN'), 'unvoted poll still shows the live label');
    assert(unvoted.indexOf('nt-poll-foot') < unvoted.indexOf('nt-poll-q'), 'live label sits above the poll question');
    assert(unvoted.includes('View Poll Results') && unvoted.includes('data-poll-view-results'), 'unvoted poll tempts with View Poll Results');
    assert(!unvoted.includes('Thanks for voting'), 'showResults does not thank before a vote');
    assert(!unvoted.includes('data-poll-submit'), 'single-answer polls do not show Submit vote');

    const multiShell = buildPollShellHtml({
        ...notice,
        poll: { ...notice.poll, allowMultiple: true, optionC: 'Maybe' },
    }, { mode: 'preview' });
    assert(multiShell.includes('data-poll-multi="1"') && multiShell.includes('data-poll-submit'), 'multi-answer polls show Submit vote');

    const longOpt = {
        active: true,
        showResults: true,
        question: 'Q',
        optionA: 'Raise monthly fares only on Zone 4 corridors',
        optionB: 'No',
    };
    assert(pollChoicesNeedStack(longOpt) === true, 'long option text opts into stacked choices');
    const longShell = buildPollShellHtml({ id: 'poll-long', poll: longOpt }, { mode: 'preview' });
    assert(longShell.includes('nt-poll-choices--stack'), 'long answers render in a stacked column');

    const hidden = buildPollShellHtml({
        ...notice,
        poll: { ...notice.poll, showResults: false },
    }, { mode: 'preview' });
    assert(hidden.includes('nt-poll-vote') && !hidden.includes('data-poll-hydrate'), 'hidden results keep vote buttons only');

    const closedShell = buildPollShellHtml({
        ...notice,
        poll: { ...notice.poll, closesAt: 1 },
    }, { mode: 'preview' });
    assert(closedShell.includes('data-poll-open="0"') && closedShell.includes('INACTIVE POLL'), 'closed poll is inactive without flipping poll.active');
    assert(closedShell.includes('data-poll-hydrate="1"') && closedShell.includes('data-poll-closed="1"'), 'closed poll opens results without a vote');
    assert(!closedShell.includes('View Poll Results') && !closedShell.includes('nt-poll-vote'), 'closed poll does not ask for a vote');

    assert(isPollOpen(withPollTiming({ active: true }, { expiresAt: now - 1 }), now) === false, 'missing closesAt inherits alert expiry');
    assert(isPollOpen(withPollTiming({ active: true }, {}), now) === true, 'no close and no alert expiry stays open');
    assert(isPollOpen(withPollTiming({ active: true, closesAt: now + 1 }, { expiresAt: now - 1 }), now) === true, 'dedicated poll close can outlive nothing once set');

    const { safeStorage } = await import('../src/lib/utils.js');
    safeStorage.setItem('poll_voted_poll-1', 'A');
    const votedShow = buildPollShellHtml(notice, { mode: 'live' });
    assert(votedShow.includes('data-poll-hydrate="1"') && votedShow.includes('Your vote'), 'after voting with showResults, the shell keeps a results well');
    assert(!votedShow.includes('nt-poll-vote'), 'after voting with showResults, vote buttons are gone');
    const votedHide = buildPollShellHtml({
        ...notice,
        poll: { ...notice.poll, showResults: false },
    }, { mode: 'live' });
    assert(votedHide.includes('Thanks for voting') && !votedHide.includes('data-poll-hydrate'), 'hidden results still thank the voter');

    const { readFileSync } = await import('node:fs');
    const hubJs = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
    assert(hubJs.includes("method: 'PUT'"), 'votes PUT to polls/{id}/{uid}');
    assert(hubJs.includes('Vote first to see the results.'), 'View Poll Results asks for a vote first');
    assert(hubJs.includes('shakePollVoteButtons'), 'View Poll Results shakes the answer buttons');
    assert(hubJs.includes('This poll is closed.'), 'closed polls tell the commuter votes are off');
    assert(hubJs.includes('ensureAnonymousAuthToken') && hubJs.includes('waitForAuthUser'), 'votes wait for a saved sign-in');
    assert(hubJs.includes('firebaseGetIdToken(user, false)'), 'votes use the saved token');
    assert(hubJs.includes('Could not record your vote. Check your connection and try again.'), 'a dropped vote names the connection');
    assert(!hubJs.includes('Firebase: Error'), 'reply errors do not surface the raw Firebase string');
    assert(alertCopyNeedsSeeMore(`${'word '.repeat(200)}`) === true, 'a long post needs See more');
    assert(alertCopyNeedsSeeMore('Short advisory.') === false, 'a short post stays open');
    assert(ALERT_SEE_MORE_WINDOW === 764, 'See more uses the 764 character window');
    assert(alertSeeMoreLimit(1) === 764 && alertSeeMoreLimit(2) === 1528 && alertSeeMoreLimit(3) === 2292, 'each See more reveals another window of the same size');
    const phrase = 'increase. Students, unemployed people a';
    const head = 'a'.repeat(ALERT_SEE_MORE_WINDOW - phrase.length);
    const sample = `${head}${phrase} and the rest of the notice keeps going.`;
    const clipped = clipHtmlToTextLength(sample, ALERT_SEE_MORE_WINDOW);
    assert(clipped === `${head}${phrase}…`, 'the first window ends on the sample phrase');
    const rich = clipHtmlToTextLength('hello <b>world</b> and more', 11);
    const richPlain = rich.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
    assert(rich.includes('<b>') && rich.includes('</b>') && richPlain === 'hello world…', `HTML clip keeps tags and stops on plain length (${richPlain})`);
    const markup = buildAlertSeeMoreMarkup(`<p>${sample}</p>`);
    assert(markup.includes('See more...') && markup.includes('data-see-more-step="1"') && markup.includes('data-alert-full'), 'See more markup stores the full post');
    assert(!markup.includes('is-collapsed'), 'See more is a character window, not a line clamp');
    const seeMoreBody = (text, step = 1) => {
        const body = {
            html: '',
            step: String(step),
            collapsed: false,
            classList: {
                add() { body.collapsed = true; },
                remove() { body.collapsed = false; },
            },
            getAttribute(name) { return name === 'data-see-more-step' ? body.step : null; },
            setAttribute(name, value) { if (name === 'data-see-more-step') body.step = String(value); },
            removeAttribute(name) { if (name === 'data-see-more-step') body.step = ''; },
            style: {},
        };
        Object.defineProperty(body, 'innerHTML', {
            get() { return body.html; },
            set(value) { body.html = value; },
        });
        const template = {
            innerHTML: text,
            removed: false,
            remove() { template.removed = true; },
        };
        const copy = {
            querySelector(sel) {
                const q = String(sel);
                if (q.includes('template')) return template;
                return body;
            },
        };
        const button = {
            removed: false,
            remove() { button.removed = true; },
            closest: () => copy,
        };
        return { body, button, template };
    };
    const shortStep = seeMoreBody('x'.repeat(900), 1);
    expandAlertSeeMore(shortStep.button);
    assert(shortStep.button.removed && shortStep.template.removed && shortStep.body.html === 'x'.repeat(900), 'a post inside the next window opens fully');
    const longStep = seeMoreBody('x'.repeat(2000), 1);
    expandAlertSeeMore(longStep.button);
    assert(!longStep.button.removed && longStep.body.step === '2' && longStep.body.html.endsWith('…') && longStep.body.html.replace(/…$/, '').length === 1528, 'a longer post keeps See more after one more window');
    expandAlertSeeMore(longStep.button);
    assert(longStep.button.removed && longStep.body.html === 'x'.repeat(2000), 'the next tap opens the rest once it fits');
    const channelJs = readFileSync(new URL('../src/lib/alerts-channel.js', import.meta.url), 'utf8');
    const feedJs = readFileSync(new URL('../src/lib/alerts-feed.js', import.meta.url), 'utf8');
    assert(feedJs.includes('See more...'), 'long posts offer See more');
    assert(channelJs.includes('buildAlertSeeMoreMarkup') && channelJs.includes('expandAlertSeeMore'), 'the feed steps See more');
    assert(hubJs.includes('buildAlertSeeMoreMarkup') && hubJs.includes('expandAlertSeeMore'), 'the notice modal steps See more');
    assert(channelJs.includes('alignAlertCardTop') && channelJs.includes('focusTop'), 'force open puts the alert top in view');
    assert(channelJs.includes('nt-alert-force-flash'), 'force open highlight is a brief flash');
    assert(hubJs.includes('focusTop: true'), 'auto open asks for the top of the alert');
    assert(channelJs.includes('reactionBreakdownPushed') && channelJs.includes("__ntHideAlertReactionBreakdown"), 'back closes the reaction counts sheet before the alerts page');
    assert(channelJs.includes('alerts-select-copy') && channelJs.includes('alerts-select-share'), 'a selected alert uses the header for copy and share');
    assert(channelJs.includes('showCopyToast') && channelJs.includes("btn.classList.toggle('hidden', !hasText)") && channelJs.includes('if (ok) clearAlertSelection()'), 'copying an alert with text confirms, then clears the highlight');
    assert(channelJs.includes("#alerts-select-bar, #alerts-select-menu, #alerts-channel-footer, #alerts-reaction-picker"), 'a tap on the alerts selection bar is not eaten by the long-press');
    const communityJs = readFileSync(new URL('../src/lib/community.js', import.meta.url), 'utf8');
    assert(communityJs.includes('showCopyToast') && communityJs.includes('syncCommunityCopyButton') && communityJs.includes('if (ok) clearCommunitySelection()'), 'copying a community message with text confirms, then clears the highlight');
    assert(communityJs.includes('data-quote-post') && communityJs.includes('jumpToQuotedCommunityPost') && communityJs.includes('nt-quote-flash'), 'a quoted community message jumps to that message');
    const quoteCss = readFileSync(new URL('../src/components/CommunityView.astro', import.meta.url), 'utf8');
    assert(quoteCss.includes('nt-quote-flash') && quoteCss.includes('color-mix'), 'the quote highlight is a visible wash, not a white flash');
    assert(hubJs.includes('showCopyToast') && hubJs.includes('syncInboxCopyButton') && hubJs.includes('if (ok) clearInboxSelection()'), 'copying a Feedback Hub message with text confirms, then clears the highlight');
    const uiSource = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(uiSource.includes('export function showCopyToast') && uiSource.includes("showToast('Copied', 'success'"), 'copy shows a short Copied toast');
    assert(channelJs.includes('navigator.share({ url: link })'), 'alert share sends the link alone');
    assert(!channelJs.includes('text: body || heading'), 'alert share does not attach the notice text');
    assert(!channelJs.includes("type: 'alert'"), 'an alert is not reported back to admins');
    assert(channelJs.includes('alertMenuActions'), 'the alert menu is only there when an admin can change poll counts');
    const alertsMarkup = readFileSync(new URL('../src/components/AlertsChannel.astro', import.meta.url), 'utf8');
    assert(alertsMarkup.includes('id="alerts-select-bar"') && alertsMarkup.includes('id="alerts-select-menu"'), 'the alerts header has a selection bar');
    assert(alertsMarkup.includes('id="alerts-select-speak"') && alertsMarkup.includes('id="alerts-select-pin"') && alertsMarkup.includes('id="alerts-select-delete"'), 'the alerts header has listen, pin, and delete');
    assert(alertsMarkup.includes('relative z-20 shrink-0') && alertsMarkup.includes('id="alerts-select-menu"'), 'the selection menu sits above the alert cards');
    const uiJs = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(uiJs.includes('__ntHideAlertReactionBreakdown'), 'history back asks the reaction sheet to close');
    const pollJs = readFileSync(new URL('../src/lib/alert-poll.js', import.meta.url), 'utf8');
    assert(pollJs.includes("data-poll-closed") && pollJs.includes('if (!voted && !closed) return'), 'closed results load without a local vote');
}

if (failures.length) {
    console.error('verify-alerts-channel failed:');
    failures.forEach((f) => console.error(' -', f));
    process.exit(1);
}
console.log('verify-alerts-channel: ok');
