/**
 * Admin island: everything the Dev Hub needs that a commuter never should
 * download (build notes, Co-Pilot, QA, telemetry charts, the classic admin.js).
 *
 * Only `admin-bridge.js` imports this, and only after a verified operator
 * session (allowlisted email, Google sign-in). Do not import it from a module
 * that loads at boot, or the admin payload ships to every commuter again.
 */
import {
    ROUTES, DYNAMIC_BASE_URL, APP_VERSION, DEFAULT_EXCLUSIONS, REGIONS, FARE_CONFIG, withBase,
    ADMIN_EMAILS, isAdminEmail, COMMUNITY_WORKER_URL, COMMUNITY_WORKER_FALLBACK_URL,
    REPLY_WORKER_URL,
    SPECIAL_DATES, HOLIDAY_NAMES, SATURDAY_PLACEHOLDER_ROUTES
} from './config.js';
import { safeStorage, escapeHTML, formatAppDate, formatAppTime, formatThreadDateLabel, normalizeStationName, flattenPublicHolidays, buildGridOrderWriteRecord, viaCodesFromGridOrderRecord } from './utils.js';
import {
    clearTrainTime,
    displaySheetClock,
    fillTrainColumn,
    formatSheetClock,
    isGridStationName,
    parseSheetClock,
    removeTrainFromRows,
    stationRowIndexes,
} from './grid-column-edit.js';
import { noticeQuotePlain, parseFeedbackAlertQuote, parseQuotedTrip } from './feedback-quote.js';
import { primeOperatorSpeech, speakOperatorCopy, stopOperatorSpeech, pauseOperatorSpeech, resumeOperatorSpeech, restartOperatorSpeech, seekOperatorSpeech, operatorSpeechState, listReadAloudArchive, openReadAloudArchive, deleteReadAloudArchive } from './operator-speech.js';
import { extraSheetKey, suggestedSheetTab, normalizeRouteSheetDates } from './route-sheets.js';
import {
    applyDraftGuard,
    buildSuggestPayload,
    composerHtmlFromResult,
    haltPanelText,
    htmlAttrUrl,
    unansweredCommuterMessages,
    suggestDraftMessageId,
    mailtoReplyUrl,
    outreachPlainText,
    SUGGEST_MAX_IMAGE_BYTES,
    SUGGEST_MAX_IMAGES,
    whatsappReplyUrl,
    noticeMediaFiles,
} from './reply-suggest.js';
import { TEXT_ASSIST_ACTIONS, comfortAssistText, assistHtmlFromText } from './text-assist.js';
import {
    adSpanForLabels,
    alignAdSeries,
    equivalentPeriodTrend,
    equivalentViewability,
    seriesTrend,
    viewabilityTrend,
} from '../../workers/nexttrain-telemetry/chart-math.js';
import { adRevenueRangeBounds, adRevenueRangeChoices } from './ad-range.js';
import { fetchLinkPreview, firstHttpUrl, listHttpUrls, samePreviewUrl } from './link-preview.js';
import {
    alertDraftFromBriefCard,
    briefDismissed,
    briefLauncherHtml,
    briefReportHtml,
    briefSky,
    buildOperatorBrief,
    dismissBrief,
    johannesburgClock,
    localBriefNote,
    localCrashReading,
    localSecurityReading,
    restoreBrief,
    scrubOperatorText,
} from './operator-brief.js';
import {
    showToast, openSmoothModal, closeSmoothModal, triggerHaptic,
    lockBackgroundScroll, unlockBackgroundScroll, bindPasswordReveal
} from './ui.js';
import {
    loadAllSchedules, pendingScheduleLoad, parseJSONSchedule, updateTime, executeRegionSwap, guardianFetch
} from './logic.js';
import { runScheduleQaReport, scanScheduleSheet, summarizeQaFindings, QA_ISSUE_TYPES } from './schedule-qa.js';
import { runZoneDistanceAudit, DEFAULT_ZONE_KM_BANDS, ZONE_KM_RANGE_LABELS } from './zone-distance-audit.js';
import { ADMIN_CHANGELOG, adminBuildSnapshot, lookupAdminChangelog, listAdminChangelogVersions, normalizeAdminChangelogKey } from './admin-changelog.js';
import { ALERT_SIGNOFF_PRESETS, applyAlertSignoff, stripAlertComposeSignoff } from './alert-signoff.js';
import { formatFeedbackDiagLine, stationChoiceLabel } from './feedback-diag-line.js';
import { $currentRouteId, $userRegion, $fullDatabase, $globalStationIndex, $deviceId, $isSimMode, $simTime } from '../store.js';
import {
    isShadowBanned,
    localBlockList,
    addToLocalBlockList,
    removeFromLocalBlockList,
    fetchUserFlags,
    fetchTrustScore,
    SHADOW_BAN_DURATIONS,
    computeBanUntil,
} from './trust.js';
import {
    sniffAttachmentFile,
    sniffAttachmentBytes,
    sanitizeAttachmentDisplayUrl,
    classifyAttachmentUrl,
    isSafeLightboxOnclick,
    lightboxOnclickJs,
    attachmentPreviewHtml,
    randomAttachmentStem,
    attachmentRejectMessage,
    ATTACHMENT_MAX_BYTES,
    ATTACHMENT_MAX_FILES,
} from './attachments.js';
import { prepareRichHtml, sanitizeRichHtml, isSafeHref } from './rich-text.js';
import { sanitizeAlertVideoUrl } from './alerts-feed.js';
import {
    getGridOrderManifest,
    getRuntimeGridOrderRecord,
    normalizeGridOrder,
    orderGridTrainIds,
    setRuntimeGridOrderConfig,
} from './grid-order.js';
import {
    inboxMessageMatchesAdmin,
    inboxReactionActorId,
    inboxReactionNeedsAdminAttention,
    renderInboxReactionChips,
    renderInboxReactionPickerHtml,
    submitInboxReaction,
} from './inbox-reactions.js';
import {
    plannerFareOverrideKey,
    buildPlannerFareOverrideRecord,
    setPlannerFareOverridesCache,
    ensurePlannerFareOverrides,
} from './planner-telemetry.js';
import {
    ROUTE_FARES_PATH,
    dumpZoneForRoute,
    ensureRouteFares,
    setRouteFaresCache,
    lookupRouteFareCap,
    buildRouteFareRecord,
} from './route-fares.js';
import { corridorCapForVote, fareCorrectionCheck } from './fare-reason.js';

function defineLive(name, getter, setter) {
    try {
        Object.defineProperty(window, name, {
            get: getter,
            set: setter || (() => {}),
            configurable: true
        });
    } catch (e) {
        window[name] = getter();
    }
}

export function exposeAdminGlobals() {
    if (typeof window === 'undefined') return;

    window.ntAlertSignoff = {
        apply: applyAlertSignoff,
        strip: stripAlertComposeSignoff,
        presets: ALERT_SIGNOFF_PRESETS,
    };
    window.ROUTES = ROUTES;
    window.DYNAMIC_BASE_URL = DYNAMIC_BASE_URL;
    window.COMMUNITY_WORKER_URL = COMMUNITY_WORKER_URL || COMMUNITY_WORKER_FALLBACK_URL;
    window.REPLY_WORKER_URL = REPLY_WORKER_URL;
    window.ntReplySuggest = {
        applyDraftGuard,
        buildSuggestPayload,
        composerHtmlFromResult,
        haltPanelText,
        htmlAttrUrl,
        unansweredCommuterMessages,
        suggestDraftMessageId,
        mailtoReplyUrl,
        outreachPlainText,
        SUGGEST_MAX_IMAGE_BYTES,
        SUGGEST_MAX_IMAGES,
        whatsappReplyUrl,
        noticeQuotePlain,
        noticeMediaFiles,
    };
    window.ntTextAssist = { TEXT_ASSIST_ACTIONS, comfortAssistText, assistHtmlFromText };
    window.ntAdChartAlign = { adSpanForLabels, alignAdSeries, equivalentPeriodTrend, equivalentViewability, seriesTrend, viewabilityTrend };
    window.ntAdRange = { adRevenueRangeBounds, adRevenueRangeChoices };
    window.ntLinkPreview = { fetchLinkPreview, firstHttpUrl, listHttpUrls, samePreviewUrl };
    window.samePreviewUrl = samePreviewUrl;
    window.ntOperatorBrief = {
        alertDraftFromBriefCard,
        briefDismissed,
        briefLauncherHtml,
        briefReportHtml,
        briefSky,
        buildOperatorBrief,
        dismissBrief,
        johannesburgClock,
        localBriefNote,
        localCrashReading,
        localSecurityReading,
        restoreBrief,
        scrubOperatorText,
    };
    window.APP_VERSION = APP_VERSION;
    window.ADMIN_EMAILS = ADMIN_EMAILS;
    window.isAdminEmail = isAdminEmail;
    window.DEFAULT_EXCLUSIONS = DEFAULT_EXCLUSIONS;
    window.REGIONS = REGIONS;
    window.FARE_CONFIG = FARE_CONFIG;
    window.withBase = withBase;
    window.SPECIAL_DATES = SPECIAL_DATES;
    window.extraSheetKey = extraSheetKey;
    window.suggestedSheetTab = suggestedSheetTab;
    window.normalizeRouteSheetDates = normalizeRouteSheetDates;
    window.HOLIDAY_NAMES = HOLIDAY_NAMES;
    window.SATURDAY_PLACEHOLDER_ROUTES = SATURDAY_PLACEHOLDER_ROUTES;
    window.normalizeStationName = normalizeStationName;
    window.ntGridColumnEdit = {
        clearTrainTime,
        displaySheetClock,
        fillTrainColumn,
        formatSheetClock,
        isGridStationName,
        parseSheetClock,
        removeTrainFromRows,
        stationRowIndexes,
    };
    window.flattenPublicHolidays = flattenPublicHolidays;
    window.safeStorage = safeStorage;
    window.escapeHTML = escapeHTML;
    window.formatAppDate = formatAppDate;
    window.formatAppTime = formatAppTime;
    window.formatThreadDateLabel = formatThreadDateLabel;
    window.parseFeedbackAlertQuote = parseFeedbackAlertQuote;
    window.parseQuotedTrip = parseQuotedTrip;
    window.ntPrimeOperatorSpeech = primeOperatorSpeech;
    window.ntSpeakOperatorCopy = speakOperatorCopy;
    window.ntStopOperatorSpeech = stopOperatorSpeech;
    window.ntPauseOperatorSpeech = pauseOperatorSpeech;
    window.ntResumeOperatorSpeech = resumeOperatorSpeech;
    window.ntRestartOperatorSpeech = restartOperatorSpeech;
    window.ntSeekOperatorSpeech = seekOperatorSpeech;
    window.ntOperatorSpeechState = operatorSpeechState;
    window.ntListReadAloudArchive = listReadAloudArchive;
    window.ntOpenReadAloudArchive = openReadAloudArchive;
    window.ntDeleteReadAloudArchive = deleteReadAloudArchive;
    window.showToast = showToast;
    window.openSmoothModal = openSmoothModal;
    window.closeSmoothModal = closeSmoothModal;
    window.triggerHaptic = triggerHaptic;
    window.lockBackgroundScroll = lockBackgroundScroll;
    window.unlockBackgroundScroll = unlockBackgroundScroll;
    window.bindPasswordReveal = bindPasswordReveal;
    window.loadAllSchedules = loadAllSchedules;
    window.ntPendingScheduleLoad = pendingScheduleLoad;
    window.parseJSONSchedule = parseJSONSchedule;
    window.updateTime = updateTime;
    window.executeRegionSwap = executeRegionSwap;
    window.guardianFetch = guardianFetch;
    window.runScheduleQaReport = runScheduleQaReport;
    window.summarizeQaFindings = summarizeQaFindings;
    window.scanScheduleSheet = scanScheduleSheet;
    window.QA_ISSUE_TYPES = QA_ISSUE_TYPES;
    window.runZoneDistanceAudit = runZoneDistanceAudit;
    window.DEFAULT_ZONE_KM_BANDS = DEFAULT_ZONE_KM_BANDS;
    window.ZONE_KM_RANGE_LABELS = ZONE_KM_RANGE_LABELS;
    window.ADMIN_CHANGELOG = ADMIN_CHANGELOG;
    window.adminBuildSnapshot = adminBuildSnapshot;
    window.lookupAdminChangelog = lookupAdminChangelog;
    window.listAdminChangelogVersions = listAdminChangelogVersions;
    window.normalizeAdminChangelogKey = normalizeAdminChangelogKey;
    window.formatFeedbackDiagLine = formatFeedbackDiagLine;
    window.stationChoiceLabel = stationChoiceLabel;
    window.getGridOrderManifest = getGridOrderManifest;
    window.getRuntimeGridOrderRecord = getRuntimeGridOrderRecord;
    window.normalizeGridOrder = normalizeGridOrder;
    window.orderGridTrainIds = orderGridTrainIds;
    window.setRuntimeGridOrderConfig = setRuntimeGridOrderConfig;
    window.buildGridOrderWriteRecord = buildGridOrderWriteRecord;
    window.viaCodesFromGridOrderRecord = viaCodesFromGridOrderRecord;
    window.inboxReactionActorId = inboxReactionActorId;
    window.inboxMessageMatchesAdmin = inboxMessageMatchesAdmin;
    window.inboxReactionNeedsAdminAttention = inboxReactionNeedsAdminAttention;
    window.renderInboxReactionChips = renderInboxReactionChips;
    window.renderInboxReactionPickerHtml = renderInboxReactionPickerHtml;
    window.submitInboxReaction = submitInboxReaction;
    window.plannerFareOverrideKey = plannerFareOverrideKey;
    window.buildPlannerFareOverrideRecord = buildPlannerFareOverrideRecord;
    window.setPlannerFareOverridesCache = setPlannerFareOverridesCache;
    window.ensurePlannerFareOverrides = ensurePlannerFareOverrides;
    window.ROUTE_FARES_PATH = ROUTE_FARES_PATH;
    window.dumpZoneForRoute = dumpZoneForRoute;
    window.ensureRouteFares = ensureRouteFares;
    window.setRouteFaresCache = setRouteFaresCache;
    window.lookupRouteFareCap = lookupRouteFareCap;
    window.buildRouteFareRecord = buildRouteFareRecord;
    window.corridorCapForVote = corridorCapForVote;
    window.fareCorrectionCheck = fareCorrectionCheck;

    window.trustIsShadowBanned = isShadowBanned;
    window.trustLocalBlockList = localBlockList;
    window.trustAddToBlockList = addToLocalBlockList;
    window.trustRemoveFromBlockList = removeFromLocalBlockList;
    window.trustFetchUserFlags = fetchUserFlags;
    window.trustFetchTrustScore = fetchTrustScore;
    window.SHADOW_BAN_DURATIONS = SHADOW_BAN_DURATIONS;
    window.trustComputeBanUntil = computeBanUntil;

    window.sniffAttachmentFile = sniffAttachmentFile;
    window.sniffAttachmentBytes = sniffAttachmentBytes;
    window.sanitizeAttachmentDisplayUrl = sanitizeAttachmentDisplayUrl;
    window.classifyAttachmentUrl = classifyAttachmentUrl;
    window.sanitizeAlertVideoUrl = sanitizeAlertVideoUrl;
    window.isSafeLightboxOnclick = isSafeLightboxOnclick;
    window.lightboxOnclickJs = lightboxOnclickJs;
    window.attachmentPreviewHtml = attachmentPreviewHtml;
    window.randomAttachmentStem = randomAttachmentStem;
    window.attachmentRejectMessage = attachmentRejectMessage;
    window.ATTACHMENT_MAX_BYTES = ATTACHMENT_MAX_BYTES;
    window.ATTACHMENT_MAX_FILES = ATTACHMENT_MAX_FILES;
    window.prepareRichHtml = prepareRichHtml;
    window.sanitizeRichHtml = sanitizeRichHtml;
    window.isSafeHref = isSafeHref;

    defineLive('currentRouteId', () => $currentRouteId.get(), (v) => $currentRouteId.set(v));
    defineLive('currentRegion', () => $userRegion.get() || 'GP', (v) => $userRegion.set(v));
    defineLive('fullDatabase', () => $fullDatabase.get(), (v) => $fullDatabase.set(v));
    defineLive('globalStationIndex', () => $globalStationIndex.get() || {}, (v) => $globalStationIndex.set(v));
    defineLive('NEXT_TRAIN_DEVICE_ID', () => $deviceId.get() || safeStorage.getItem('next_train_device_id'));
    defineLive('isSimMode', () => $isSimMode.get(), (v) => $isSimMode.set(!!v));
    defineLive('simTimeStr', () => $simTime.get(), (v) => $simTime.set(v || null));
    defineLive('simDayIndex', () => (window.__ntSimDayIndex ?? null), (v) => {
        window.__ntSimDayIndex = (v === null || v === undefined || v === '') ? null : Number(v);
    });

    if (!window.trackAnalyticsEvent) {
        window.trackAnalyticsEvent = (name, params) => {
            try { window.gtag?.('event', name, params || {}); } catch (e) {}
        };
    }
}

function loadClassicAdminScript() {
    return new Promise((resolve, reject) => {
        if (window.Admin) {
            resolve(window.Admin);
            return;
        }
        const existing = document.querySelector('script[data-admin-classic]');
        if (existing) {
            existing.addEventListener('load', () => resolve(window.Admin));
            existing.addEventListener('error', reject);
            return;
        }
        const script = document.createElement('script');
        // Cache-bust so Dev Mode picks up admin.js fixes (SW/HTTP cache otherwise sticks)
        script.src = `${withBase('/js/admin.js')}?v=${encodeURIComponent(APP_VERSION)}`;
        script.async = true;
        script.dataset.adminClassic = '1';
        script.onload = () => resolve(window.Admin);
        script.onerror = () => reject(new Error('Failed to load admin.js'));
        document.head.appendChild(script);
    });
}

/** Expose globals, fetch classic admin.js, and init it once. */
export async function loadAdminIsland() {
    exposeAdminGlobals();
    await loadClassicAdminScript();
    if (window.Admin?.init && !window.__ntAdminInited) {
        window.Admin.init();
        window.__ntAdminInited = true;
    }
    return window.Admin || null;
}
