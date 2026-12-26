/**
 * METRORAIL NEXT TRAIN - RENDERER ENGINE (V7_06.17 - Astro MPA Migration)
 * ------------------------------------------------
 * This module handles all DOM injection, HTML string generation, and timetable snapshots.
 * It separates the "View" from the "Logic" (ui.js/logic.js).
 */

import { 
    $userRegion, $currentRouteId, $userProfile, $fullDatabase, $schedules, 
    $globalStationIndex, $globalExclusions, $globalDisruptions 
} from '../store.js';

import { 
    ROUTES, CHANGELOG_DATA, CORRIDOR_META, getCorridorLabel, APP_VERSION, SPECIAL_DATES, HOLIDAY_NAMES
} from './config.js';

import { orderGridTrainIds, getRuntimeGridOrderRecord } from './grid-order.js';

import { 
    normalizeStationName, timeToSeconds, formatTimeDisplay, isRealTime, isExpressSkip,
    isVariantStationName, mergeVariantLabels, viaCodesFromGridOrderRecord, escapeHTML, safeStorage,
    formatRouteLabelHtml, formatRouteLabelPlain, expandJhbLabel, corridorEyebrowLabel, fitRouteNameNodes, fitJhbNodes, routePrimaryGridDirection, shortSharedSourceLabel, lineSwatchClass, routeInkClass, trainEndLabelHtml,
    scheduleCacheSlot, routeSheetKeyForDay, warningTriangleSvg, gridNoticeShowsOnDay,
    resolveOperatingDayType, simUsesSpecificDate, sheetStationTitle, timetableStationName
} from './utils.js';

import { 
    currentTime, currentDayType, currentDayIndex, getScheduleFromDb
} from './logic.js';
import { extraKempTrainIds, kempTrainIds, siblingSheetKey, withExtraTrainColumns, provisionalMarkHtml, provisionalMentionHtml } from './live-board.js';
import { downloadImageFile } from './save-image.js';
import { effectiveRouteSheetMode } from './route-sheets.js';

import { buildTrainReportSlotHtml, buildTrainTitleReportButton } from './delay-reports.js';
import { showToast, triggerHaptic } from './ui.js';
import { trackAnalyticsEvent } from './analytics.js';
import { decorateJourneyLive } from './ride-pings.js';
import {
    collectHubOnwardOptions,
    fitOnwardRowLabels,
    resolveTransferHubName,
} from './transfer-card.js';
import { saturdayNoServiceCopy } from './saturday-service.js';
import { resolveHolidayDayType } from './holiday-approvals.js';
import {
    liveBoardJourneyKey,
    liveBoardNextAvailKey,
    liveBoardStaticKey,
    normalizeCountdownLabel,
    countdownHtml,
    tryPatchLiveBoardCountdown,
    stampLiveBoardCard,
    isQuietBoardPaint,
} from './live-board-paint.js';
import { disruptedStationMap, disruptionAppliesToTime, disruptionIsAllDay } from './disruption-zones.js';

/**
 * Font size for a status tag that is wider than its column.
 * Short tags (NO SVC, KEMP) pass through at the gold size.
 * Long names scale down, and stop at a readable floor.
 */
export function fittedStatusFontPx(basePx, neededPx, availablePx, minPx = 6.5) {
    const base = Number(basePx);
    const needed = Number(neededPx);
    const available = Number(availablePx);
    const floor = Number(minPx) > 0 ? Number(minPx) : 6.5;
    if (!(base > 0) || !(needed > 0) || !(available > 0)) return base > 0 ? base : floor;
    const comfort = Math.max(1, available - 4);
    if (needed <= comfort) return base;
    const scaled = Math.round((base * (comfort / needed)) * 10) / 10;
    return Math.min(base, Math.max(floor, scaled));
}

/** Shrink a long status name into the normal train column. NO SVC stays put. */
export function fitGridStatusTags(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll('.nt-fit-status').forEach((label) => {
        const status = label.closest('.nt-grid-train-status');
        const th = label.closest('th');
        if (!status || !th) return;
        const row = th.parentElement;
        const sample = row
            ? [...row.children].find((cell) => cell !== th && cell.querySelector?.('.nt-grid-train-id') && !cell.querySelector('.nt-fit-status'))
            : null;
        const box = sample?.clientWidth || parseFloat(getComputedStyle(th).minWidth) || 0;
        if (!(box > 0)) return;
        const boxCs = getComputedStyle(sample || th);
        const pad = (parseFloat(boxCs.paddingLeft) || 0) + (parseFloat(boxCs.paddingRight) || 0);
        const available = Math.max(8, box - pad);
        label.style.display = 'inline-block';
        label.style.whiteSpace = 'nowrap';
        label.style.fontSize = '';
        label.style.letterSpacing = '';
        const base = parseFloat(getComputedStyle(status).fontSize) || 8;
        const track = /letter-spacing:\s*0\.08em/.test(status.getAttribute('style') || '') ? 0.08 : 0.02;
        const floor = 7;
        const room = Math.max(8, available - 4);
        label.style.position = 'absolute';
        let size = base;
        const applySize = (px) => {
            label.style.fontSize = `${px}px`;
            label.style.letterSpacing = px >= base - 0.05
                ? `${track}em`
                : `${Math.round(track * (px / base) * 1000) / 1000}em`;
        };
        applySize(size);
        while (size > floor && label.scrollWidth > room) {
            size = Math.round((size - 0.5) * 10) / 10;
            applySize(size);
        }
        const fittedWidth = label.scrollWidth;
        label.style.position = '';
        if (size >= base - 0.05) {
            label.style.fontSize = '';
            label.style.letterSpacing = '';
            return;
        }
        if (fittedWidth > room) {
            const thCs = getComputedStyle(th);
            const thPad = (parseFloat(thCs.paddingLeft) || 0) + (parseFloat(thCs.paddingRight) || 0);
            th.style.minWidth = `${Math.ceil(fittedWidth + thPad + 4)}px`;
        }
    });
}

// --- Astro MPA Migration Shims ---
const getCurrentDayType = () => typeof window !== 'undefined' && window.currentDayType ? window.currentDayType : 'weekday';
const getCurrentDayIndex = () => typeof window !== 'undefined' && window.currentDayIndex !== undefined ? window.currentDayIndex : 1;
const getCurrentTime = () => typeof window !== 'undefined' && window.currentTime ? window.currentTime : "12:00:00";
const isTrainExcluded = (train, route, day, surface = 'in_app') => typeof window !== 'undefined' && window.isTrainExcluded ? window.isTrainExcluded(train, route, day, surface) : false;
const isTrainProvisional = (train, route, day, schedule, surface = 'grid') => typeof window !== 'undefined' && window.isTrainProvisional ? window.isTrainProvisional(train, route, day, schedule, surface) : false;
/** Ban/special still applies live; export tags honour showOnExport (default true). */
const exclusionShowsOnExport = (train, route, day) => {
    if (typeof window === 'undefined') return false;
    if (!isTrainExcluded(train, route, day, 'export')) return false;
    const rule = typeof window.getTrainExclusionRule === 'function'
        ? window.getTrainExclusionRule(train, route, day)
        : null;
    if (!rule) return false;
    return rule.showOnExport !== false;
};

function firstTrainDayBit(dayName) {
    const name = String(dayName || 'Tomorrow');
    return name === 'Tomorrow' ? 'tomorrow' : `on ${name}`;
}

/** Sentence-case day inside a CTA: "See tomorrow schedule", "See Monday schedule". */
function scheduleDayLabel(dayName) {
    const name = String(dayName || 'Tomorrow');
    return /^(today|tomorrow)$/i.test(name) ? name.toLowerCase() : name;
}

function emptyBoardHeadline(kind, dayName, holidayName) {
    const dayBit = firstTrainDayBit(dayName);
    if (kind === 'holiday' && holidayName) return `No ${holidayName} service · first ${dayBit}:`;
    if (kind === 'weekend') return `No weekend service · first ${dayBit}:`;
    if (kind === 'noservice') return `No service today · first ${dayBit}:`;
    return `No more trains today · first ${dayBit}:`;
}

/** Named public holiday for the board the commuter is looking at. Generic sim days stay unnamed. */
function boardHolidayName() {
    const simActive = typeof window !== 'undefined' && !!window.isSimMode;
    if (simActive && !simUsesSpecificDate()) return '';
    let dateToCheck = new Date();
    if (simActive && simUsesSpecificDate() && typeof document !== 'undefined') {
        const dateInput = document.getElementById('sim-date');
        if (dateInput instanceof HTMLInputElement && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.value || '')) {
            const parts = dateInput.value.split('-').map(Number);
            dateToCheck = new Date(parts[0], parts[1] - 1, parts[2]);
        }
    }
    const dateKey = `${String(dateToCheck.getMonth() + 1).padStart(2, '0')}-${String(dateToCheck.getDate()).padStart(2, '0')}`;
    const name = HOLIDAY_NAMES?.[dateKey] || '';
    if (!name) return '';
    const route = ROUTES[$currentRouteId.get()];
    const region = route?.region || $userRegion.get() || 'GP';
    const holidayType = resolveHolidayDayType(dateKey, region, dateToCheck.getFullYear()) || SPECIAL_DATES?.[dateKey] || null;
    const operating = resolveOperatingDayType(dateToCheck.getDay(), holidayType, region);
    if (operating !== 'saturday' && operating !== 'public_holiday') return '';
    return name;
}

/** What's New copy must read as human: no em/en dashes. */
export function sanitizeWhatsNewText(html) {
    return String(html || '')
        .replace(/\u2014/g, ' - ')
        .replace(/\u2013/g, '-');
}

/** Keep an operator report tap on the title. Everyone else taps the name to read Prov. */
function trainMentionHtml(titleBtn, label, trainId, provisional, className) {
    if (!provisional) return titleBtn;
    if (String(titleBtn || '').includes('data-open-train-report')) return `${titleBtn}${provisionalMarkHtml(trainId)}`;
    return provisionalMentionHtml(trainId, label, className);
}

export const Renderer = {

    // --- 1. DYNAMIC MENU GENERATION ---

    renderRouteMenu: (containerId, routes, activeRouteId) => {
        if (typeof document === 'undefined') return;
        const container = document.getElementById(containerId);
        if (!container) return;

        const categoryOrder = [
            ...new Set(Object.values(CORRIDOR_META).map((m) => m.label)),
            'Other Routes',
        ];
        const groups = {};
        Object.values(routes).forEach(route => {
            if (route.id === 'special_event') return;
            const cat = getCorridorLabel(route) || 'Other Routes';
            if (!groups[cat]) groups[cat] = [];
            groups[cat].push(route);
        });

        let html = '';

        if (routes['special_event'] && routes['special_event'].isActive) {
            const r = routes['special_event'];
            const isActive = r.id === activeRouteId;
            const activeBg = isActive ? 'bg-yellow-100 dark:bg-yellow-900/40' : 'hover:bg-yellow-50 dark:hover:bg-yellow-900/20';
            html += `
                <div id="special-event-section" class="mb-3 rounded-xl overflow-hidden border border-yellow-200 dark:border-yellow-800 shadow-sm">
                    <li class="text-[10px] font-black text-yellow-600 dark:text-yellow-400 uppercase tracking-widest px-4 py-2 bg-yellow-50 dark:bg-yellow-900/30 flex items-center animate-pulse"><span class="mr-1">⭐</span> SPECIAL EVENT</li>
                    <li class="list-none">
                        <a class="block px-4 py-3 ${activeBg} transition-colors cursor-pointer flex items-center justify-between text-sm font-black text-yellow-700 dark:text-yellow-400" data-route-id="${r.id}">
                            <div class="flex items-center min-w-0 pr-2">
                                <span class="mr-2 flex-shrink-0">⭐</span>
                                <span class="truncate">${r.name}</span>
                            </div>
                            ${isActive ? '<svg class="w-5 h-5 text-yellow-600 dark:text-yellow-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>' : ''}
                        </a>
                    </li>
                </div>
            `;
        }

        const activeRegString = $userRegion.get() || 'GP';
        const savedDefault = safeStorage.getItem('defaultRoute_' + activeRegString);
        
        if (savedDefault && routes[savedDefault] && savedDefault !== 'special_event') {
            const r = routes[savedDefault];
            const isActive = r.id === activeRouteId;
            const activeBg = isActive ? 'font-black' : 'font-bold';
            const dotColor = Renderer._getDotColor(r.colorClass);
            const pinBar = lineSwatchClass(r.colorClass, 'bg');
            
            html += `
                <div id="pinned-section" class="mb-3 rounded-xl overflow-hidden">
                    <li class="list-none">
                        <a class="flex items-stretch ${activeBg} transition-colors cursor-pointer text-sm" data-route-id="${r.id}">
                            <span class="nt-line-bar w-1 shrink-0 ${pinBar}" aria-hidden="true"></span>
                            <div class="flex items-center min-w-0 flex-1 py-3 pl-3 pr-2">
                                <span class="w-3 h-3 rounded-full mr-3 flex-shrink-0 ${dotColor} ${isActive ? 'ring-2 ring-blue-300 dark:ring-blue-700' : ''}"></span>
                                <span class="nt-pinned-label text-xs font-semibold mr-2 flex-shrink-0">Pinned</span>
                                <span class="truncate" data-route-raw="${escapeHTML(r.name)}">${formatRouteLabelHtml(r.name)}</span>
                            </div>
                        </a>
                    </li>
                </div>
            `;
        }

        categoryOrder.forEach(cat => {
            if (groups[cat]) {
                const catShort = corridorEyebrowLabel(cat);
                html += `<li class="nt-eyebrow px-1 pb-2 pt-4 list-none select-none" data-jhb-short="${escapeHTML(catShort)}" data-jhb-long="${escapeHTML(corridorEyebrowLabel(expandJhbLabel(cat)))}">${escapeHTML(catShort)}</li>`;
                html += `<div class="nt-card mb-4 py-1 overflow-hidden">`;
                
                groups[cat].forEach(r => {
                    const isActive = r.id === activeRouteId;
                    const activeBg = isActive ? 'nt-selected-wash font-black' : 'hover:bg-gray-50 dark:hover:bg-gray-700/50 text-gray-700 dark:text-gray-200 font-medium';
                    const displayName = formatRouteLabelHtml(r.name);
                    
                    if (!r.isActive) {
                        html += `
                            <li class="list-none opacity-60 bg-gray-50 dark:bg-gray-800/30">
                                <a class="flex items-stretch cursor-not-allowed text-sm text-gray-500 dark:text-gray-400" data-route-id="${r.id}">
                                    <span class="nt-line-bar w-1 shrink-0 bg-gray-300 dark:bg-gray-600" aria-hidden="true"></span>
                                    <div class="flex items-center min-w-0 flex-1 py-3 pl-3 pr-3">
                                        <div class="w-7 h-7 rounded-md flex items-center justify-center mr-3 flex-shrink-0 bg-gray-200 dark:bg-gray-700 text-gray-400">
                                            <svg class="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="16" rx="2" ry="2"></rect><path d="M4 11h16"></path><path d="M12 3v8"></path><path d="M8 19l-2 3"></path><path d="M18 22l-2-3"></path><path d="M8 15h0"></path><path d="M16 15h0"></path></svg>
                                        </div>
                                        <span class="truncate" data-route-raw="${escapeHTML(r.name)}">${displayName}</span>
                                        <span class="nt-chip ml-2 flex-shrink-0">Soon</span>
                                    </div>
                                </a>
                            </li>
                        `;
                    } else {
                        const bar = lineSwatchClass(r.colorClass, 'bg');

                        html += `
                            <li class="list-none">
                                <a class="flex items-stretch ${activeBg} transition-colors cursor-pointer text-sm rounded-lg mx-2 mb-1 w-[calc(100%-1rem)] overflow-hidden" data-route-id="${r.id}">
                                    <span class="nt-line-bar w-1 shrink-0 ${bar}" aria-hidden="true"></span>
                                    <div class="flex items-center min-w-0 flex-1 py-3.5 pl-3 pr-3">
                                        <div class="w-7 h-7 rounded-md flex items-center justify-center mr-3 flex-shrink-0 bg-gray-100 dark:bg-gray-700/70 text-gray-500 dark:text-gray-300">
                                            <svg class="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="16" rx="2" ry="2"></rect><path d="M4 11h16"></path><path d="M12 3v8"></path><path d="M8 19l-2 3"></path><path d="M18 22l-2-3"></path><path d="M8 15h0"></path><path d="M16 15h0"></path></svg>
                                        </div>
                                        <span class="truncate" data-route-raw="${escapeHTML(r.name)}">${displayName}</span>
                                        ${isActive ? '<svg class="w-4 h-4 ml-2 text-blue-600 dark:text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"></path></svg>' : ''}
                                    </div>
                                </a>
                            </li>
                        `;
                    }
                });
                html += `</div>`;
            }
        });

        container.innerHTML = html;
        const fitNames = () => {
            if (!container.isConnected) return;
            fitRouteNameNodes(container);
            fitJhbNodes(container);
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitNames);
        else fitNames();
    },

    renderWelcomeList: (containerId, routes, onSelectCallback) => {
        if (typeof document === 'undefined') return;
        const container = document.getElementById(containerId);
        if (!container) return;

        container.innerHTML = "";
        
        Object.values(routes).forEach(route => {
            if (route.id === 'special_event') return;

            const btn = document.createElement('button');
            const displayName = formatRouteLabelHtml(route.name);
            
            if (route.isActive) {
                const borderColor = lineSwatchClass(route.colorClass, 'border');

                btn.className = `w-full text-left p-4 rounded-xl shadow-md flex items-center justify-between group transition-all transform hover:scale-[1.02] active:scale-95 bg-white dark:bg-gray-800 border-l-4 ${borderColor}`;
                
                btn.innerHTML = `
                    <div class="min-w-0 pr-2">
                        <span class="block text-sm font-bold text-gray-900 dark:text-white truncate" data-route-raw="${escapeHTML(route.name)}">${displayName}</span>
                        <span class="text-xs text-gray-500 dark:text-gray-400">View schedules</span>
                    </div>
                    <svg class="w-5 h-5 text-gray-400 group-hover:text-blue-500 transition-colors flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>
                `;

                if (typeof onSelectCallback === 'function') {
                    btn.onclick = () => onSelectCallback(route.id);
                }
            } else {
                btn.className = `w-full text-left p-4 rounded-xl shadow-md flex items-center justify-between bg-gray-50 dark:bg-gray-800/40 border-l-4 border-gray-300 dark:border-gray-700 opacity-80 cursor-not-allowed transition-all`;
                
                btn.innerHTML = `
                    <div class="min-w-0 pr-2">
                        <span class="block text-sm font-bold text-gray-500 dark:text-gray-400 truncate" data-route-raw="${escapeHTML(route.name)}">${displayName}</span>
                        <span class="text-[10px] font-black text-yellow-600 dark:text-yellow-500 uppercase tracking-widest mt-0.5 inline-block">🚧 Coming Soon</span>
                    </div>
                    <svg class="w-5 h-5 text-gray-300 dark:text-gray-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                `;

                btn.onclick = () => {
                    if (typeof showToast === 'function') {
                        showToast(`The ${formatRouteLabelPlain(route.name)} schedule is launching soon!`, 'info', 2500);
                    }
                };
            }

            container.appendChild(btn);
        });
        const fitNames = () => {
            if (!container.isConnected) return;
            fitRouteNameNodes(container);
            fitJhbNodes(container);
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitNames);
        else fitNames();
    },

    // --- 2. LAYOUT PLACEHOLDERS & ERRORS ---

    renderSkeletonLoader: (element) => {
        if (!element) return;
        element.innerHTML = `
            <div class="flex flex-row items-center w-full space-x-3 h-24 animate-pulse bg-gray-100 dark:bg-gray-800 rounded-lg p-2">
                <div class="relative w-1/2 h-full bg-gray-300 dark:bg-gray-700 rounded-lg shadow-sm flex-shrink-0"></div>
                <div class="w-1/2 flex flex-col justify-center items-center space-y-2">
                    <div class="h-3 bg-gray-300 dark:bg-gray-700 rounded w-3/4"></div>
                    <div class="h-2 bg-gray-300 dark:bg-gray-700 rounded w-1/2"></div>
                    <div class="h-5 bg-gray-300 dark:bg-gray-700 rounded w-full mt-1"></div>
                </div>
            </div>
        `;
    },

    renderPlaceholder: (element1, element2) => {
        // Shake the *visible* station field (search input). #station-select stays hidden.
        const triggerShake = `
            const inp = document.getElementById('station-search-input');
            const sel = document.getElementById('station-select');
            const target = (inp && !inp.classList.contains('hidden')) ? inp : sel;
            if (target) {
                target.classList.add('animate-shake', 'ring-4', 'ring-blue-300');
                setTimeout(() => target.classList.remove('animate-shake', 'ring-4', 'ring-blue-300'), 500);
                target.focus?.();
            }
        `.replace(/\n/g, ' ');

        const placeholderHTML = `
            <div onclick="${triggerShake}" class="min-h-[96px] h-auto flex flex-col justify-center items-center text-gray-400 dark:text-gray-500 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 rounded-xl transition-colors group w-full shadow-sm border border-dashed border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800/50">
                <svg class="w-6 h-6 mb-1 opacity-50 group-hover:scale-110 transition-transform text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                <span class="text-xs font-bold group-hover:text-blue-500 transition-colors">Select station above</span>
            </div>`;

        const placeholderKey = liveBoardStaticKey('placeholder');
        if (element1) {
            element1.innerHTML = placeholderHTML;
            stampLiveBoardCard(element1, placeholderKey);
        }
        if (element2) {
            element2.innerHTML = placeholderHTML;
            stampLiveBoardCard(element2, placeholderKey);
        }
    },

    renderRouteError: (element, error) => {
        const html = `<div class="text-center p-3 bg-red-100 dark:bg-red-900 rounded-md border border-red-400 dark:border-red-700"><div class="mb-1 flex justify-center text-red-600 dark:text-red-300">${warningTriangleSvg('w-6 h-6')}</div><p class="text-red-800 dark:text-red-200 text-sm font-medium">Connection failed. Please check internet.</p></div>`;
        if (element) element.innerHTML = html;
    },

    renderComingSoon: (element, routeName) => {
        const msg = `
            <div class="flex flex-col items-center justify-center p-6 bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-dashed border-gray-300 dark:border-gray-600 text-center w-full">
                <div class="w-16 h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mb-4 shadow-inner">
                    <span class="text-3xl">🚧</span>
                </div>
                <h3 class="text-xl font-black text-gray-900 dark:text-white mb-2">Route Under Construction</h3>
                <p class="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
                    We are currently building the digital timetable for the <strong class="text-blue-600 dark:text-blue-400">${formatRouteLabelHtml(routeName)}</strong> corridor.
                </p>
                
                <div class="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-100 dark:border-blue-800 w-full text-left">
                    <p class="text-xs font-bold text-blue-800 dark:text-blue-300 mb-1 uppercase tracking-wider">Do you commute on this line?</p>
                    <p class="text-xs text-gray-700 dark:text-gray-300 mb-4">
                        If you have recent photos of the official station timetables, you can help us launch this route faster!
                    </p>
                    <a href="https://docs.google.com/forms/d/e/1FAIpQLSe7lhoUNKQFOiW1d6_7ezCHJvyOL5GkHNH1Oetmvdqgee16jw/viewform" target="_blank" data-coming-soon-form class="flex items-center justify-center w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg shadow transition-colors text-sm group">
                        <svg class="w-4 h-4 mr-2 group-hover:-translate-y-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4 4m0 0L8 8m4-4v12"></path></svg>
                        Share Schedules
                    </a>
                </div>
            </div>
        `;
        if (element) {
            const pHeader = document.getElementById('pretoria-header');
            const pienHeader = document.getElementById('pienaarspoort-header');
            
            if (pHeader) pHeader.parentElement.style.display = 'none';
            if (pienHeader) pienHeader.parentElement.style.display = 'none';
            
            const parent = element.closest('.space-y-6') || element.closest('.space-y-4');
            if (parent) {
                parent.innerHTML = msg;
                parent.querySelector('[data-coming-soon-form]')?.addEventListener('click', () => {
                    trackAnalyticsEvent('open_google_form_feedback', { location: 'coming_soon', route_name: routeName || '' });
                });
            } else {
                element.innerHTML = msg;
                element.querySelector('[data-coming-soon-form]')?.addEventListener('click', () => {
                    trackAnalyticsEvent('open_google_form_feedback', { location: 'coming_soon', route_name: routeName || '' });
                });
            }
        }
    },

    renderAtDestination: (element) => {
        if (!element) return;
        const hereKey = liveBoardStaticKey('here');
        const showingHere = element.getAttribute('data-nt-board-key') === hereKey
            && String(element.textContent || '').includes("You're here");
        if (isQuietBoardPaint() && showingHere) return;
        element.innerHTML = `
            <div class="h-24 flex flex-col justify-center items-center gap-1.5">
                <svg class="w-7 h-7 text-blue-500 dark:text-blue-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path fill-rule="evenodd" d="M11.54 22.351l.07.04.028.016a.76.76 0 00.723 0l.028-.015.071-.041a16.975 16.975 0 001.144-.742 19.58 19.58 0 002.683-2.282c1.944-1.99 3.963-4.98 3.963-8.827a8.25 8.25 0 00-16.5 0c0 3.846 2.02 6.837 3.963 8.827a19.58 19.58 0 002.682 2.282 16.975 16.975 0 001.145.742zM12 13.5a3 3 0 100-6 3 3 0 000 6z" clip-rule="evenodd" />
                </svg>
                <div class="text-sm font-bold text-gray-900 dark:text-white">You're here</div>
            </div>
        `;
        stampLiveBoardCard(element, hereKey);
    },

    emptyScheduledBoardHtml: (label = 'No scheduled trains.') => `
            <div class="h-24 flex flex-col justify-center items-center gap-1.5">
                <svg class="w-7 h-7 text-blue-500 dark:text-blue-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12.75 12.75a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM7.5 15.75a.75.75 0 100-1.5.75.75 0 000 1.5zM8.25 10.5a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM15.75 10.5a.75.75 0 100-1.5.75.75 0 000 1.5zM16.5 15.75a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM12.75 15.75a.75.75 0 100-1.5.75.75 0 000 1.5zM12 18.75a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                    <path fill-rule="evenodd" d="M6.75 2.25A.75.75 0 017.5 3v1.5h9V3A.75.75 0 0118 3v1.5h.75a3 3 0 013 3v11.25a3 3 0 01-3 3H5.25a3 3 0 01-3-3V7.5a3 3 0 013-3H6V3a.75.75 0 01.75-.75zm13.5 9a1.5 1.5 0 00-1.5-1.5H5.25a1.5 1.5 0 00-1.5 1.5v7.5a1.5 1.5 0 001.5 1.5h13.5a1.5 1.5 0 001.5-1.5v-7.5z" clip-rule="evenodd" />
                </svg>
                <div class="text-sm font-bold text-gray-900 dark:text-white">${escapeHTML(label)}</div>
            </div>
        `,

    renderEmptyScheduledBoard: (element, label = 'No scheduled trains.') => {
        if (!element) return;
        element.innerHTML = Renderer.emptyScheduledBoardHtml(label);
    },

    renderNoWeekendService: (element, destination, firstNextTrain, dayOffset) => {
        let timeHTML = 'N/A';
        let timeDiffStr = '';
        const nextDayInfo = typeof window.getLookaheadDayInfo === 'function'
            ? window.getLookaheadDayInfo(dayOffset || 1)
            : { name: 'Monday', type: 'weekday' };

        if (firstNextTrain) {
            const rawTime = firstNextTrain.departureTime || firstNextTrain.train1.departureTime;
            const departureTime = formatTimeDisplay(rawTime);
            timeDiffStr = (typeof window.calculateTimeDiffString === 'function')
                ? window.calculateTimeDiffString(rawTime, dayOffset)
                : "";
            if (timeDiffStr) timeDiffStr = normalizeCountdownLabel(timeDiffStr);
            timeHTML = `<div class="nt-type-display">${departureTime}</div>${countdownHtml(timeDiffStr, 'font-medium')}`;
        } else {
            timeHTML = `<div class="text-lg font-bold text-gray-500">No Data</div>`;
        }

        const safeDestForClick = escapeHTML(destination).replace(/&#39;/g, "\\'");
        const buttonHTML = `<button onclick="window.openScheduleModal('${safeDestForClick}', '${nextDayInfo.type}')" class="mt-3 nt-btn-tonal nt-btn-sm">See ${scheduleDayLabel(nextDayInfo.name)} schedule</button>`;

        const firstTime = firstNextTrain
            ? formatTimeDisplay(firstNextTrain.departureTime || firstNextTrain.train1.departureTime)
            : '';
        const holidayName = boardHolidayName();
        const headline = holidayName
            ? emptyBoardHeadline('holiday', nextDayInfo.name, holidayName)
            : emptyBoardHeadline('weekend', nextDayInfo.name, firstTime);
        const closedCopy = holidayName
            ? `This route does not run on ${holidayName}`
            : 'This route does not run on Saturdays';
        const weekendKey = liveBoardStaticKey('weekend', destination, firstTime);
        if (tryPatchLiveBoardCountdown(element, weekendKey, timeDiffStr)) return;

        const weekendAnim = isQuietBoardPaint() ? '' : ' animate-fade-in-up';
        element.innerHTML = `
            <div class="flex flex-col justify-center items-center w-full py-2 px-2${weekendAnim}">
                <div class="text-sm font-bold text-red-600 dark:text-red-400 text-center px-2 leading-snug">${headline}</div>
                <p class="text-[10px] text-gray-500 dark:text-gray-400 mt-1 text-center px-2 leading-snug">${closedCopy}</p>
                <div class="nt-time-well text-center mt-2 w-3/4">
                    ${timeHTML}
                </div>
                ${buttonHTML}
            </div>
        `;
        stampLiveBoardCard(element, weekendKey);
    },

    renderNoService: (element, destination, firstNextTrain, dayOffset, openModalCallback) => {
        let timeHTML = 'N/A';
        let timeDiffStr = '';
        
        const nextDayInfo = typeof window.getLookaheadDayInfo === 'function' 
            ? window.getLookaheadDayInfo(dayOffset || 1) 
            : { name: 'Monday', type: 'weekday' };

        if (firstNextTrain) {
            const rawTime = firstNextTrain.departureTime || firstNextTrain.train1.departureTime;
            const departureTime = formatTimeDisplay(rawTime);
            timeDiffStr = (typeof window.calculateTimeDiffString === 'function') 
                ? window.calculateTimeDiffString(rawTime, dayOffset) 
                : ""; 
            
            if (timeDiffStr) timeDiffStr = normalizeCountdownLabel(timeDiffStr);
            
            timeHTML = `<div class="nt-type-display">${departureTime}</div>${countdownHtml(timeDiffStr, 'font-medium')}`;
        } else {
            timeHTML = `<div class="text-lg font-bold text-gray-500">No Data</div>`;
        }
        
        const safeDestForClick = escapeHTML(destination).replace(/&#39;/g, "\\'");
        const buttonHTML = `<button onclick="window.openScheduleModal('${safeDestForClick}', '${nextDayInfo.type}')" class="mt-3 nt-btn-tonal nt-btn-sm">Check ${scheduleDayLabel(nextDayInfo.name)} schedule</button>`;

        const firstTime = firstNextTrain
            ? formatTimeDisplay(firstNextTrain.departureTime || firstNextTrain.train1.departureTime)
            : '';
        const headline = emptyBoardHeadline('noservice', nextDayInfo.name, firstTime);
        const nosvcKey = liveBoardStaticKey('noservice', destination, firstTime);
        if (tryPatchLiveBoardCountdown(element, nosvcKey, timeDiffStr)) return;

        // --- GUARDIAN PHASE 4: CROSS-CORRIDOR LIVE BOARD DISRUPTION EVALUATOR ---
        let disruptionHtml = '';
        if (typeof window.getTripDisruptions === 'function' && true) {
            let stopsArray = [];
            const origin = (typeof (document.getElementById("station-select")) !== 'undefined' && (document.getElementById("station-select"))) ? (document.getElementById("station-select")).value : "";
            if (origin && typeof (window.allStations || []) !== 'undefined' && (window.allStations || []).length > 0) {
                const oIdx = (window.allStations || []).findIndex(s => normalizeStationName(s) === normalizeStationName(origin));
                const dIdx = (window.allStations || []).findIndex(s => normalizeStationName(s) === normalizeStationName(destination));
                if (oIdx !== -1 && dIdx !== -1) {
                    const start = Math.min(oIdx, dIdx);
                    const end = Math.max(oIdx, dIdx);
                    for (let i = start; i <= end; i++) stopsArray.push({ station: (window.allStations || [])[i] });
                } else {
                    stopsArray = [{ station: origin }, { station: destination }];
                }
            } else {
                stopsArray = [{ station: origin || "" }, { station: destination }];
            }

            const activeDisruptions = window.getTripDisruptions((window._liveRouteId), stopsArray);
            if (activeDisruptions && activeDisruptions.length > 0) {
                const routeDisruption = activeDisruptions.find(d => d.tier === 'CRITICAL') || activeDisruptions[0];
                
                const isCritical = routeDisruption.tier === 'CRITICAL';
                const btnClass = isCritical
                    ? 'bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-800/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50' 
                    : 'bg-yellow-50 dark:bg-yellow-900/20 hover:bg-yellow-100 dark:hover:bg-yellow-800/40 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800/50';

                const svgIcon = isCritical 
                    ? `<svg class="w-3.5 h-3.5 mr-1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
                    : `<svg class="w-3.5 h-3.5 mr-1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;

                const labelText = routeDisruption.buttonText ? escapeHTML(routeDisruption.buttonText) : (isCritical ? 'Line Severed' : 'Expect Delays');
                
                disruptionHtml = `
                    <div class="mt-1 flex justify-center w-full px-2">
                        <button type="button" onclick="window.openDisruptionModal('${routeDisruption.id}')" class="${btnClass} px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors flex items-center animate-pulse truncate max-w-full focus:outline-none">
                            ${svgIcon} <span class="truncate">${labelText}</span>
                        </button>
                    </div>
                `;
            }
        }

        const nosvcAnim = isQuietBoardPaint() ? '' : ' animate-fade-in-up';
        element.innerHTML = `
            <div class="flex flex-col justify-center items-center w-full py-2${nosvcAnim}">
                <div class="text-sm font-bold text-gray-600 dark:text-gray-400 text-center px-2 leading-snug">${headline}</div>
                ${disruptionHtml}
                <div class="nt-time-well text-center mt-2 w-3/4">
                    ${timeHTML}
                </div>
                ${buttonHTML}
            </div>
        `;
        stampLiveBoardCard(element, nosvcKey);
    },

    renderNextAvailableTrain: (element, destination, firstTrain, dayName, dayType, dayOffset) => {
        const rawTime = firstTrain.departureTime || firstTrain.train1.departureTime;
        const departureTime = formatTimeDisplay(rawTime);
        let timeDiffStr = (typeof window.calculateTimeDiffString === 'function') 
            ? window.calculateTimeDiffString(rawTime, dayOffset) 
            : "";
        
        if (timeDiffStr) timeDiffStr = normalizeCountdownLabel(timeDiffStr);
        const nextKey = liveBoardNextAvailKey(destination, rawTime, dayOffset);
        if (tryPatchLiveBoardCountdown(element, nextKey, timeDiffStr, { clockTime: departureTime })) return;
        
        const safeDest = escapeHTML(destination);
        const safeDestForClick = safeDest.replace(/&#39;/g, "\\'");
        const headline = emptyBoardHeadline('none', dayName, departureTime);

        // --- GUARDIAN PHASE 4: CROSS-CORRIDOR LIVE BOARD DISRUPTION EVALUATOR ---
        let disruptionHtml = '';
        if (typeof window.getTripDisruptions === 'function' && true) {
            let stopsArray = [];
            const origin = (typeof (document.getElementById("station-select")) !== 'undefined' && (document.getElementById("station-select"))) ? (document.getElementById("station-select")).value : "";
            if (origin && typeof (window.allStations || []) !== 'undefined' && (window.allStations || []).length > 0) {
                const oIdx = (window.allStations || []).findIndex(s => normalizeStationName(s) === normalizeStationName(origin));
                const dIdx = (window.allStations || []).findIndex(s => normalizeStationName(s) === normalizeStationName(destination));
                if (oIdx !== -1 && dIdx !== -1) {
                    const start = Math.min(oIdx, dIdx);
                    const end = Math.max(oIdx, dIdx);
                    for (let i = start; i <= end; i++) stopsArray.push({ station: (window.allStations || [])[i] });
                } else {
                    stopsArray = [{ station: origin }, { station: destination }];
                }
            } else {
                stopsArray = [{ station: origin || "" }, { station: destination }];
            }

            const activeDisruptions = window.getTripDisruptions((window._liveRouteId), stopsArray);
            if (activeDisruptions && activeDisruptions.length > 0) {
                const routeDisruption = activeDisruptions.find(d => d.tier === 'CRITICAL') || activeDisruptions[0];
                
                const isCritical = routeDisruption.tier === 'CRITICAL';
                const btnClass = isCritical
                    ? 'bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-800/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50' 
                    : 'bg-yellow-50 dark:bg-yellow-900/20 hover:bg-yellow-100 dark:hover:bg-yellow-800/40 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800/50';

                const svgIcon = isCritical 
                    ? `<svg class="w-3.5 h-3.5 mr-1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
                    : `<svg class="w-3.5 h-3.5 mr-1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;

                const labelText = routeDisruption.buttonText ? escapeHTML(routeDisruption.buttonText) : (isCritical ? 'Line Severed' : 'Expect Delays');
                
                disruptionHtml = `
                    <button type="button" onclick="window.openDisruptionModal('${routeDisruption.id}')" class="${btnClass} px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors flex items-center animate-pulse truncate max-w-[46%] focus:outline-none">
                        ${svgIcon} <span class="truncate">${labelText}</span>
                    </button>
                `;
            }
        }

        const scheduleBtn = `<button onclick="window.openScheduleModal('${safeDestForClick}', '${dayType}')" class="nt-btn-tonal nt-btn-sm shrink-0">See ${scheduleDayLabel(dayName)} schedule</button>`;
        const actionsRow = disruptionHtml
            ? `<div class="mt-3 flex items-center justify-center gap-2 w-full px-2">${scheduleBtn}${disruptionHtml}</div>`
            : `<div class="mt-3">${scheduleBtn}</div>`;

        element.innerHTML = `
            <div class="flex flex-col justify-center items-center w-full py-2">
                <div class="text-sm font-bold text-gray-600 dark:text-gray-400 text-center px-2 leading-snug">${headline}</div>
                <div class="nt-time-well text-center mt-2 w-3/4">
                    <div class="nt-type-display" data-nt-deptime>${departureTime}</div>
                    ${countdownHtml(timeDiffStr, 'font-medium')}
                </div>
                ${actionsRow}
            </div>
        `;
        stampLiveBoardCard(element, nextKey);
    },

    renderJourney: (element, journey, destination) => {
        let timeClass = "bg-gray-200 dark:bg-gray-900";
        if (journey.isLastTrain) {
            timeClass = "bg-red-100 dark:bg-red-900 border border-red-400 dark:border-red-500";
        } else if (journey.isFirstTrain) {
            timeClass = "bg-green-100 dark:bg-green-900 border border-green-400 dark:border-green-500";
        }
        
        const rawTime = journey.departureTime || journey.train1.departureTime;
        const safeTrainName = escapeHTML(journey.train || journey.train1.train);
        const safeDest = escapeHTML(destination);
        const liveStation = (typeof document !== 'undefined' && document.getElementById('station-select')?.value) || '';
        const liveTrainId = journey.train || journey.train1?.train || '';
        const liveArrRaw = journey.arrivalTime || journey.train1?.arrivalAtTransfer || '';
        const liveDeco = decorateJourneyLive(liveTrainId, liveStation, rawTime, liveArrRaw);
        const clockTime = liveDeco.useLive ? liveDeco.liveTime : rawTime;
        const safeDepTime = escapeHTML(formatTimeDisplay(clockTime));
        let timeDiffStr = (typeof window.calculateTimeDiffString === 'function') 
            ? window.calculateTimeDiffString(clockTime) 
            : "";
            
        if (timeDiffStr) timeDiffStr = normalizeCountdownLabel(timeDiffStr);
        const schedNote = liveDeco.schedNote
            ? `<div class="text-[9px] font-semibold text-gray-500 dark:text-gray-400 mt-0.5">${escapeHTML(liveDeco.schedNote)}</div>`
            : '';
        const liveHintHtml = liveDeco.liveHint
            ? `<div class="text-[9px] font-bold text-blue-600 dark:text-blue-300 mt-0.5">${escapeHTML(liveDeco.liveHint)}</div>`
            : '';
        const onTrainHtml = '';
        const boardKey = liveBoardJourneyKey(journey, destination, liveStation);
        if (tryPatchLiveBoardCountdown(element, boardKey, timeDiffStr, { clockTime: safeDepTime })) return;
        element.innerHTML = "";
        
        const safeDestForClick = safeDest.replace(/&#39;/g, "\\'"); 
        const buttonHtml = `<button type="button" onclick="window.openScheduleModal('${safeDestForClick}')" class="nt-upcoming-link">See upcoming trains<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;

        let sharedTag = "";
        if (journey.isShared && journey.sourceRoute) {
             const routeName = shortSharedSourceLabel(journey.sourceRoute);
             const ink = routeInkClass(ROUTES, journey.sourceRoute);
             const listedEnd = Renderer._applyUIIntercepts(normalizeStationName(destination || ''));

             if (journey.isDivergent) {
                 const divDest = Renderer._applyUIIntercepts(journey.actualDestName);
                 sharedTag = `<div class="mt-0.5 w-full flex justify-center">${trainEndLabelHtml({
                     kind: 'caution',
                     name: divDest,
                     colorClass: ink,
                     spoken: `Does not continue to ${listedEnd}. Goes to ${divDest}.`,
                     size: 'sm',
                     align: 'center',
                 })}</div>`;
             } else {
                 sharedTag = `<div class="mt-0.5 w-full flex justify-center">${trainEndLabelHtml({
                     kind: 'from',
                     name: routeName,
                     colorClass: ink,
                     spoken: `From ${routeName}`,
                     size: 'sm',
                     align: 'center',
                 })}</div>`;
             }
        }

        // --- GUARDIAN PHASE 4: CROSS-CORRIDOR LIVE BOARD DISRUPTION EVALUATOR ---
        let disruptionHtml = '';
        let isForceTerminated = false;
        let overrideActualDest = null;
        
        if (typeof window.getTripDisruptions === 'function' && true) {
            let stopsArray = [];
            const origin = (typeof (document.getElementById("station-select")) !== 'undefined' && (document.getElementById("station-select"))) ? (document.getElementById("station-select")).value : "";
            if (origin && typeof (window.allStations || []) !== 'undefined' && (window.allStations || []).length > 0) {
                const oIdx = (window.allStations || []).findIndex(s => normalizeStationName(s) === normalizeStationName(origin));
                const dIdx = (window.allStations || []).findIndex(s => normalizeStationName(s) === normalizeStationName(destination));
                if (oIdx !== -1 && dIdx !== -1) {
                    const start = Math.min(oIdx, dIdx);
                    const end = Math.max(oIdx, dIdx);
                    for (let i = start; i <= end; i++) stopsArray.push({ station: (window.allStations || [])[i] });
                } else {
                    stopsArray = [{ station: origin }, { station: destination }];
                }
            } else {
                stopsArray = [{ station: origin || "" }, { station: destination }];
            }

            const activeDisruptions = window.getTripDisruptions((window._liveRouteId), stopsArray);
            if (activeDisruptions && activeDisruptions.length > 0) {
                // Priority: CRITICAL first, then WARNING
                const routeDisruption = activeDisruptions.find(d => d.tier === 'CRITICAL') || activeDisruptions[0];
                
                const isCritical = routeDisruption.tier === 'CRITICAL';
                const btnClass = isCritical
                    ? 'bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-800/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50' 
                    : 'bg-yellow-50 dark:bg-yellow-900/20 hover:bg-yellow-100 dark:hover:bg-yellow-800/40 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800/50';

                const svgIcon = isCritical 
                    ? `<svg class="w-3.5 h-3.5 mr-1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
                    : `<svg class="w-3.5 h-3.5 mr-1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;

                const labelText = routeDisruption.buttonText ? escapeHTML(routeDisruption.buttonText) : (isCritical ? 'Line Severed' : 'Expect Delays');
                
                disruptionHtml = `
                    <div class="mt-1.5 flex justify-center w-full px-1">
                        <button type="button" onclick="window.openDisruptionModal('${routeDisruption.id}')" class="${btnClass} px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors flex items-center animate-pulse truncate max-w-full focus:outline-none">
                            ${svgIcon} <span class="truncate">${labelText}</span>
                        </button>
                    </div>
                `;

                // Terminal Truncation Logic for CRITICAL Severances
                if (routeDisruption.tier === 'CRITICAL' && routeDisruption.stations && routeDisruption.stations.length >= 2) {
                    if (origin && typeof (window.allStations || []) !== 'undefined' && (window.allStations || []).length > 0) {
                        
                        const getNormalizedIdx = (station) => {
                            if (!station) return -1;
                            const normTarget = normalizeStationName(station);
                            return (window.allStations || []).findIndex(s => normalizeStationName(s) === normTarget);
                        };

                        const originIdx = getNormalizedIdx(origin);
                        const cutAIdx = getNormalizedIdx(routeDisruption.stations[0]);
                        const cutBIdx = getNormalizedIdx(routeDisruption.stations[1]);
                        const destIdx = getNormalizedIdx(destination);

                        if (originIdx !== -1 && destIdx !== -1 && cutAIdx !== -1 && cutBIdx !== -1) {
                            const minCut = Math.min(cutAIdx, cutBIdx);
                            const maxCut = Math.max(cutAIdx, cutBIdx);
                            const minTrip = Math.min(originIdx, destIdx);
                            const maxTrip = Math.max(originIdx, destIdx);

                            // If trip originates on one side of the cut and destination is on the other
                            if (minTrip <= minCut && maxTrip >= maxCut) {
                                const distA = Math.abs(cutAIdx - originIdx);
                                const distB = Math.abs(cutBIdx - originIdx);
                                const terminalStation = distA < distB ? routeDisruption.stations[0] : routeDisruption.stations[1];
                                
                                overrideActualDest = terminalStation;
                                isForceTerminated = true;
                            }
                        }
                    }
                }
            }
        }
        // ---------------------------------------------------------

        const reportStation = (typeof document !== 'undefined' && document.getElementById('station-select')?.value) || '';
        const reportRouteId = (typeof window !== 'undefined' && window._liveRouteId) || '';
        const reportTrainId = journey.train || journey.train1?.train || '';
        const reportArr = journey.arrivalTime || journey.train1?.arrivalAtTransfer || '';
        const reportCtx = {
            routeId: reportRouteId,
            trainId: reportTrainId,
            scheduledTime: rawTime,
            arrivalTime: reportArr,
            station: reportStation,
            destination: destination || '',
        };
        const reportSlotHtml = buildTrainReportSlotHtml(reportCtx);

        if (journey.type === 'direct') {
            let actualDest = journey.actualDestination ? Renderer._applyUIIntercepts(normalizeStationName(journey.actualDestination)) : '';
            if (isForceTerminated && overrideActualDest) {
                actualDest = Renderer._applyUIIntercepts(normalizeStationName(overrideActualDest));
            }
            const normDest = Renderer._applyUIIntercepts(normalizeStationName(destination));
            
            const isSpecialTrain = journey.exclusionType === 'special';
            let trainTitle = isSpecialTrain ? `Special Train ${safeTrainName}` : `Direct Train ${safeTrainName}`;
            let titleColor = "text-gray-900 dark:text-white";
            
            if (journey.isLastTrain) {
                trainTitle = isSpecialTrain ? `Special Train ${safeTrainName}` : `Direct Train ${safeTrainName}`;
                titleColor = "text-red-600 dark:text-red-400";
            }

            const shownArr = liveDeco.useLive && liveDeco.liveArrival ? liveDeco.liveArrival : journey.arrivalTime;
            let detailLine = shownArr ? `Arrives ${escapeHTML(formatTimeDisplay(shownArr))}` : "Arrival time n/a.";
            let detailColor = "nt-card-meta";

            if (actualDest && normDest && actualDest !== normDest) {
                detailLine = `Terminates at ${actualDest}`;
                detailColor = isForceTerminated ? "text-red-600 dark:text-red-400 font-black" : "text-orange-700 dark:text-orange-400 font-bold";
            }

            const titleClass = `inline-flex items-center justify-center max-w-full text-[11px] font-bold ${titleColor} leading-tight mb-1 focus:outline-none hover:opacity-80 active:scale-[0.98] transition`;
            const titleBtn = buildTrainTitleReportButton({
                label: trainTitle,
                ...reportCtx,
                className: titleClass,
            });
            const titleShown = trainMentionHtml(titleBtn, trainTitle, reportTrainId, journey.provisional, titleClass);

            element.innerHTML = `
                <div class="flex flex-row items-stretch w-full gap-2.5 sm:gap-3">
                    <!-- TIME BOX -->
                    <div data-nt-time-tile data-route="${escapeHTML(reportRouteId)}" data-train="${escapeHTML(String(reportTrainId))}" data-dep="${escapeHTML(String(rawTime || ''))}" data-station="${escapeHTML(reportStation)}" class="relative w-[42%] min-w-[9.25rem] max-w-[11.25rem] h-auto min-h-[96px] flex flex-col justify-center items-center text-center p-1 pb-7 ${timeClass} rounded-xl flex-shrink-0 self-stretch">
                        <div class="text-2xl font-black text-gray-900 dark:text-white leading-tight" data-nt-deptime>${safeDepTime}</div>
                        ${countdownHtml(timeDiffStr, 'font-bold')}
                        <div data-nt-time-status class="hidden"></div>
                        ${liveHintHtml}
                        ${schedNote}
                        ${sharedTag}
                        ${buttonHtml}
                    </div>
                    
                    <!-- DESCRIPTION BOX -->
                    <div class="flex-1 min-w-0 h-auto min-h-[96px] flex flex-col justify-center items-center text-center p-1.5 bg-gray-50 dark:bg-gray-800/50 rounded-xl self-stretch">
                        <div class="flex items-center justify-center gap-1 max-w-full flex-wrap">${titleShown}</div>
                        <div class="text-[10px] ${detailColor} leading-tight break-words w-full px-1 min-w-0" title="${detailLine}">
                            ${detailLine}
                        </div>
                        ${disruptionHtml}
                        ${reportSlotHtml}
                        ${onTrainHtml}
                    </div>
                </div>
            `;
        } else if (journey.type === 'transfer') {
            const hubRaw = resolveTransferHubName(journey);
            const hubLabel = Renderer._applyUIIntercepts(escapeHTML(hubRaw));
            const arrivalAtTransfer = escapeHTML(formatTimeDisplay(journey.train1.arrivalAtTransfer));
            const onwardOptions = collectHubOnwardOptions(journey, reportRouteId);

            let titleColor = "text-gray-900 dark:text-white";
            if (journey.isLastTrain) titleColor = "text-red-600 dark:text-red-400";

            let train1Label = `Train ${safeTrainName}`;
            const shuttleClass = `inline-flex items-center justify-center max-w-full text-[11px] font-black ${titleColor} mb-0.5 focus:outline-none hover:opacity-80`;
            const shuttleBtn = buildTrainTitleReportButton({
                label: `Shuttle ${train1Label}`,
                ...reportCtx,
                className: shuttleClass,
            });
            const shuttleShown = trainMentionHtml(shuttleBtn, `Shuttle ${train1Label}`, reportTrainId, journey.train1?.provisional, shuttleClass);

            const onwardRows = onwardOptions.map((opt) => {
                const destLabel = Renderer._applyUIIntercepts(opt.actualDestination || '');
                const destSafe = escapeHTML(destLabel);
                const depLabel = escapeHTML(formatTimeDisplay(opt.departureTime));
                const onwardClass = 'shrink-0 inline-flex items-baseline text-[9px] font-bold tracking-wide whitespace-nowrap focus:outline-none hover:opacity-80 [&_span]:whitespace-nowrap [&_span]:break-keep';
                const trainBtn = buildTrainTitleReportButton({
                    label: `Train ${opt.train}`,
                    routeId: reportRouteId,
                    trainId: opt.train,
                    scheduledTime: opt.departureTime,
                    arrivalTime: opt.arrivalTime || '',
                    station: reportStation,
                    destination: opt.actualDestination || destination || '',
                    className: onwardClass,
                });
                const trainShown = trainMentionHtml(trainBtn, `Train ${opt.train}`, opt.train, opt.provisional, onwardClass);
                return `
                    <div data-nt-onward-row class="flex items-baseline justify-center w-full min-w-0 whitespace-nowrap text-center text-[9px] text-gray-600 dark:text-gray-400 leading-none" data-route="${escapeHTML(reportRouteId)}" data-train="${escapeHTML(String(opt.train || ''))}" data-dep="${escapeHTML(String(opt.departureTime || ''))}" data-station="${escapeHTML(hubRaw || '')}">
                        <span data-nt-onward-dest data-full-name="${destSafe}" class="font-bold min-w-0" title="${destSafe}">${destSafe}</span>
                        <span class="font-normal opacity-70 shrink-0">&nbsp;·&nbsp;</span>
                        ${trainShown}
                        <span class="font-normal opacity-80 shrink-0">&nbsp;·&nbsp;${depLabel}</span>
                    </div>
                `;
            }).join('');

            const bottomBlock = `
                <div class="text-[9px] leading-tight w-full min-w-0 space-y-1">
                    <div class="text-[10px] font-black text-gray-900 dark:text-white text-center">At ${hubLabel}</div>
                    ${onwardRows}
                </div>
            `;
            
            element.innerHTML = `
                <div class="flex flex-row items-stretch w-full gap-1.5">
                    <!-- TIME BOX -->
                    <div data-nt-time-tile data-route="${escapeHTML(reportRouteId)}" data-train="${escapeHTML(String(reportTrainId))}" data-dep="${escapeHTML(String(rawTime || ''))}" data-station="${escapeHTML(reportStation)}" class="relative w-[42%] min-w-[9.25rem] max-w-[11.25rem] h-auto min-h-[110px] flex flex-col justify-center items-center text-center p-1 pb-7 ${timeClass} rounded-xl flex-shrink-0 self-stretch">
                        <div class="text-2xl font-black text-gray-900 dark:text-white leading-tight" data-nt-deptime>${safeDepTime}</div>
                        ${countdownHtml(timeDiffStr, 'font-bold')}
                        <div data-nt-time-status class="hidden"></div>
                        ${liveHintHtml}
                        ${schedNote}
                        ${sharedTag}
                        ${buttonHtml}
                    </div>
                    
                    <!-- DESCRIPTION BOX -->
                    <div class="flex-1 min-w-0 flex flex-col justify-center items-center text-center px-1 py-1.5 bg-gray-50 dark:bg-gray-800/50 rounded-xl h-full min-h-[110px] self-stretch">
                        <div class="border-b border-gray-200 dark:border-gray-700 pb-1.5 mb-1.5 w-full min-w-0">
                            <div class="flex items-center justify-center gap-1 max-w-full flex-wrap">${shuttleShown}</div>
                            <div class="text-[9px] text-gray-600 dark:text-gray-400 font-bold break-words w-full" title="To ${hubLabel} · Arr ${arrivalAtTransfer}">To ${hubLabel} <span class="font-normal opacity-80">· Arr ${arrivalAtTransfer}</span></div>
                        </div>
                        ${bottomBlock}
                        ${disruptionHtml}
                        ${reportSlotHtml}
                        ${onTrainHtml}
                    </div>
                </div>
            `;
            const fitRows = () => fitOnwardRowLabels(element);
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitRows);
            else fitRows();
        }
        stampLiveBoardCard(element, boardKey);
    },


    // --- 3. TIMETABLE DAILY MATRIX COMPILER ---

    /**
     * Irene sheets list the whole Kempton corridor, with blank cells past Irene.
     * Drop those rows before a Kempton column is copied on, or the grafted time
     * makes Kempton Park, Oakmoor, and the other outer stops appear.
     */
    _ireneRowsWithOwnTimes: (schedule) => {
        const ownIds = (schedule?.headers || [])
            .map((header) => String(header || '').trim())
            .filter((header) => /^\d{4}[a-zA-Z]*$/.test(header));
        const rows = (schedule?.rows || []).filter((row) => {
            const station = String(row?.STATION || '');
            if (!station || /updated/i.test(station) || isVariantStationName(station)) return true;
            return ownIds.some((id) => isRealTime(row[id]));
        });
        return { ...schedule, rows };
    },

    _buildGridHTML: (schedule, sheetName, routeId, dayIdx, highlightNextTrain = true, isExport = false, dayType = null) => {
        const kempIds = new Set();
        if (routeId === 'pta-irene') {
            schedule = Renderer._ireneRowsWithOwnTimes(schedule);
            const sibKey = siblingSheetKey(routeId, sheetName);
            const db = $fullDatabase.get();
            if (sibKey && db && db[sibKey]) {
                const sibling = getScheduleFromDb(db, sibKey);
                for (const id of kempTrainIds(routeId, schedule, sibling)) kempIds.add(String(id));
                if (!isExport) {
                    const extra = extraKempTrainIds(schedule, sibling);
                    if (extra.length) {
                        schedule = withExtraTrainColumns(schedule, sibling, extra);
                        for (const id of extra) kempIds.add(String(id));
                    }
                }
            }
        }
        // Irene toward Pretoria: a KEMP train started at Kempton Park.
        // Pretoria toward Irene: the same train continues past Irene to Kempton Park.
        const kempStartsAtKempton = /(?:irene_to_pta|kemp_to_pta)/.test(String(sheetName || ''));
        const kempAria = (train) => (kempStartsAtKempton
            ? `Train ${escapeHTML(String(train || ''))} starts at Kempton Park. Irene is not the first stop.`
            : `Train ${escapeHTML(String(train || ''))} continues to Kempton Park. Irene is not the last stop.`);
        const kempFromAttr = kempStartsAtKempton ? ' data-kemp-from="1"' : '';
        const trainCols = schedule.headers.slice(1).filter(header => /^\d{4}[a-zA-Z]*$/.test(header.trim()));
        const masterStations = (typeof window !== 'undefined' && typeof window.routeGeometryStations === 'function')
            ? (window.routeGeometryStations(routeId) || [])
            : [];
        const gridDayType = dayType
            || (typeof window !== 'undefined' && window._gridSelectedDay)
            || (dayIdx === 0 ? 'sunday' : dayIdx === 6 ? 'saturday' : getCurrentDayType());
        const disruptedRows = disruptedStationMap(routeId, masterStations, $globalDisruptions.get() || {}, gridDayType);
        const sortedCols = orderGridTrainIds(sheetName, trainCols, schedule.rows, {
            region: $userRegion.get(),
            manifestOrder: schedule.columnOrder,
        });

        let selectedStation = "";
        if (!isExport && typeof document !== 'undefined') {
            const selectEl = document.getElementById('station-select');
            if (selectEl && 'value' in selectEl && selectEl.value) {
                selectedStation = selectEl.value;
            }
        }

        let activeColIndex = -1;
        
        if (highlightNextTrain && !isExport && typeof currentTime !== 'undefined') {
             const nowSec = timeToSeconds(getCurrentTime());
             for (let i = 0; i < sortedCols.length; i++) {
                 let targetTimeSec = 0;
                 let foundTime = false;

                 if (selectedStation) {
                     const targetRow = schedule.rows.find(r => r.STATION === selectedStation);
                     if (targetRow) {
                         const val = targetRow[sortedCols[i]];
                         if (val && val !== "-" && /^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/.test(String(val).trim())) {
                             targetTimeSec = timeToSeconds(val);
                             foundTime = true;
                         }
                     }
                 }
                 
                 if (!foundTime) {
                     for (const row of schedule.rows) {
                         const val = row[sortedCols[i]];
                         if (val && val !== "-" && /^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/.test(String(val).trim())) {
                             targetTimeSec = timeToSeconds(val);
                             foundTime = true;
                             break;
                         }
                     }
                 }

                 if (foundTime && targetTimeSec >= nowSec) { activeColIndex = i; break; }
             }
        }

        const showRightAnchor = isExport && sortedCols.length >= 20;
        const getAbbrev = (name) => {
            const map = {
                "PRETORIA": "PTA", "JOHANNESBURG": "JHB", "GERMISTON": "GERM", "MABOPANE": "MABO",
                "SAULSVILLE": "SAUL", "BELLE OMBRE": "BELL", "PIENAARSPOORT": "PIEN", "KEMPTON PARK": "KEMP",
                "CAPE TOWN": "CPT", "BELLVILLE": "BELL", "KOEDOESPOORT": "KOED", "ATTERIDGEVILLE": "ATTR",
                "LERALLA": "LERA", "KWESINE": "KWES", "RANDFONTEIN": "RAND", "NALEDI": "NALD"
            };
            const upper = name.trim().toUpperCase();
            return map[upper] || upper.substring(0, 4);
        };

        const isTallGrid = !isExport && schedule.rows.length > 15;
        const paddingClass = isExport ? 'p-2' : (isTallGrid ? 'py-2 px-3' : 'p-3'); 
        const fontSizeClass = isExport ? 'text-sm' : 'text-xs'; 
        const minWidthClass = showRightAnchor ? 'min-w-[46px]' : 'min-w-[70px]';
        const stationHeadWidth = isExport ? 'min-w-[140px]' : 'w-0';
        const stationCellWidth = isExport ? 'truncate max-w-[140px]' : 'w-0';
        const stationHeadLabel = isExport ? 'Station' : '<div class="w-max max-w-[140px] truncate">Station</div>';
        
        let tableClass = isExport ? (showRightAnchor ? 'export-compact' : '') : 'bg-white dark:bg-gray-900';
        let theadClass = isExport ? '' : 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-200'; 
        let stickyHeaderClass = isExport ? '' : 'bg-gray-200 dark:bg-gray-700 border-gray-300 dark:border-gray-600'; 
        let borderClass = isExport ? '' : 'border-gray-300 dark:border-gray-700';
        let tbodyClass = isExport ? '' : 'bg-white dark:bg-gray-900';
        let stickyCellClass = isExport ? 'nt-station-col' : 'nt-station-col bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white';

        let gridNoticeHtml = '';
        const globalExclData = $globalExclusions.get();
        if (!isExport && globalExclData && globalExclData[routeId] && globalExclData[routeId]['_grid_notice']) {
            const noticeNode = globalExclData[routeId]['_grid_notice'];
            const noticeText = noticeNode.text;
            if (noticeNode.showInApp !== false && noticeText && noticeText.trim() !== '' && gridNoticeShowsOnDay(noticeNode, gridDayType)) {
                const cleanText = escapeHTML(noticeText);
                gridNoticeHtml = `
                    <div class="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-3 mx-3 my-4 text-[11px] sm:text-xs text-blue-800 dark:text-blue-300 font-medium shadow-sm rounded-r flex items-start">
                        <span class="mr-2 text-sm leading-none">ℹ️</span>
                        <div>
                            <b class="font-black uppercase tracking-wider block mb-0.5">Service Update</b>
                            <span class="leading-relaxed">${cleanText}</span>
                        </div>
                    </div>
                `;
            }
        }

        const viaRegion = ROUTES[routeId]?.region || $userRegion.get();
        const variantByTrain = mergeVariantLabels(
            schedule,
            viaCodesFromGridOrderRecord(getRuntimeGridOrderRecord(viaRegion, sheetName))
        );
        let html = `
            ${gridNoticeHtml}
            <table class="w-full ${fontSizeClass} text-left border-collapse ${tableClass}">
                <thead class="text-[10px] uppercase ${theadClass} sticky top-0 z-20 shadow-sm">
                    <tr>
                        <th class="nt-station-col sticky left-0 z-30 ${stickyHeaderClass} ${paddingClass} border-b border-r font-bold ${stationHeadWidth} ${isExport ? '' : 'nt-station-scroll-shade'} text-left pl-3">${stationHeadLabel}</th>
                        ${sortedCols.map((h, i) => {
                            const isHighlight = i === activeColIndex;
                            const viaLabel = variantByTrain[h] || '';
                            const exclusionType = isTrainExcluded(h, routeId, dayIdx, isExport ? 'export' : 'grid');
                            const provisional = isTrainProvisional(h, routeId, dayIdx, schedule, isExport ? 'export' : 'grid');
                            const paintExclusion = !!exclusionType && (!isExport || exclusionShowsOnExport(h, routeId, dayIdx));
                            
                            let bgClass = '';
                            const trainIdStyle = isExport
                                ? 'display:block;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:18px;font-weight:400;letter-spacing:normal;color:#0f172a;line-height:21px;'
                                : 'display:block;font-weight:inherit;color:inherit;line-height:14px;';
                            const stack = (statusHtml, statusStyle = '') => {
                                const statusHidden = !statusHtml || statusHtml === '&nbsp;' || /visibility:\s*hidden/.test(statusStyle);
                                if (isExport && statusHidden) {
                                    return `<span class="nt-grid-train-id" style="${trainIdStyle}">${h}</span>`;
                                }
                                return `<span class="nt-grid-train-head" style="display:grid;grid-template-rows:11px ${isExport ? '21px' : '14px'};align-items:center;justify-items:center;gap:2px;line-height:1;white-space:nowrap;"><span class="nt-grid-train-status" style="display:flex;height:11px;align-items:center;justify-content:center;${statusStyle}">${statusHtml}</span><span class="nt-grid-train-id" style="${trainIdStyle}">${h}</span></span>`;
                            };
                            let headerContent = stack('&nbsp;', 'visibility:hidden;');
                            const continuesToKemp = kempIds.has(String(h));
                            // Same status-slot metrics as NO SVC. Blue, because the train runs.
                            // A longer name is marked nt-fit-status and scaled into this column.
                            const noteTagStyle = isExport
                                ? 'font-size:9px;font-weight:800;letter-spacing:0.08em;color:#1e40af;'
                                : 'font-size:8px;color:#1d4ed8;font-weight:900;letter-spacing:0.02em;text-decoration:underline dotted #93c5fd;text-underline-offset:2px;';
                            const noteHeadClass = isExport
                                ? 'export-note-col'
                                : 'nt-selected-wash';
                            
                            if (paintExclusion && exclusionType === 'special') {
                                const splIcon = `<svg class="inline-block w-2 h-2 mr-0.5 mb-[1px]" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
                                if (isExport) {
                                    bgClass = 'export-spl-col';
                                    headerContent = stack(`${splIcon} SPL`, 'font-size:7px;color:#16a34a;font-weight:900;letter-spacing:0.5px;');
                                } else {
                                    bgClass = 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 opacity-95';
                                    headerContent = stack(`${splIcon} SPL`, 'font-size:8px;color:#16a34a;font-weight:900;letter-spacing:0.02em;');
                                }
                            } else if (paintExclusion) {
                                const banIcon = `<svg class="inline-block w-2 h-2 mr-0.5 mb-[1px]" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>`;
                                if (isExport) {
                                    bgClass = 'export-banned-col';
                                    headerContent = stack('NO SVC', 'font-size:9px;font-weight:800;letter-spacing:0.08em;color:#b91c1c;');
                                } else {
                                    bgClass = 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 opacity-90';
                                    headerContent = stack(`${banIcon} NO SVC`, 'font-size:8px;color:#dc2626;font-weight:900;letter-spacing:0.02em;text-decoration:underline dotted #f87171;text-underline-offset:2px;');
                                }
                            } else if (provisional) {
                                headerContent = stack('Prov', noteTagStyle);
                                bgClass = noteHeadClass;
                                if (!isExport && isHighlight) bgClass += ' font-bold';
                            } else if (continuesToKemp) {
                                headerContent = stack('KEMP', noteTagStyle);
                                bgClass = noteHeadClass;
                                if (!isExport && isHighlight) bgClass += ' font-bold';
                            } else if (viaLabel) {
                                headerContent = stack(`<span class="nt-fit-status">${escapeHTML(viaLabel)}</span>`, noteTagStyle);
                                bgClass = noteHeadClass;
                                if (!isExport && isHighlight) bgClass += ' font-bold';
                            } else if (!isExport && isHighlight) {
                                bgClass = 'nt-selected-wash font-bold';
                            }

                            const exclHeadAttrs = (!isExport && paintExclusion && exclusionType !== 'special')
                                ? ` data-excl-open="1" data-excl-route="${escapeHTML(String(routeId || ''))}" data-excl-train="${escapeHTML(String(h || ''))}" data-excl-day="${Number(dayIdx)}" tabindex="0" role="button" aria-label="Why train ${escapeHTML(String(h))} has no service"`
                                : '';
                            const provHeadAttrs = (!isExport && provisional && !paintExclusion)
                                ? ` data-prov-open="1" data-prov-train="${escapeHTML(String(h || ''))}" tabindex="0" role="button" aria-label="Train ${escapeHTML(String(h))} is provisional"`
                                : '';
                            const kempHeadAttrs = (!isExport && continuesToKemp && !paintExclusion && !provisional)
                                ? ` data-kemp-open="1" data-kemp-train="${escapeHTML(String(h || ''))}"${kempFromAttr} tabindex="0" role="button" aria-label="${kempAria(h)}"`
                                : '';
                            const viaColumn = !!(viaLabel && !paintExclusion && !continuesToKemp && !provisional);
                            const viaHeadAttrs = (!isExport && viaColumn)
                                ? ` data-via-open="1" data-via-train="${escapeHTML(String(h || ''))}" data-via-route="${escapeHTML(viaLabel)}" tabindex="0" role="button" aria-label="Train ${escapeHTML(String(h))} goes via the ${escapeHTML(viaLabel)} route"`
                                : '';
                            const wrapClass = (isExport && paintExclusion && exclusionType !== 'special') ? 'whitespace-normal' : 'whitespace-nowrap';
                            const provisionalAttrs = provisional ? ' data-provisional="1"' : '';
                            return `<th class="${paddingClass} border-b border-r ${borderClass} ${wrapClass} text-center ${bgClass} ${minWidthClass}" ${isHighlight ? 'id="grid-active-col"' : ''} ${!isExport ? `data-nt-live-host="${escapeHTML(String(h || ''))}"` : ''}${provisionalAttrs}${exclHeadAttrs}${provHeadAttrs}${kempHeadAttrs}${viaHeadAttrs}>${headerContent}</th>`;
                        }).join('')}
                        ${showRightAnchor ? `<th class="right-anchor-header ${paddingClass} border-b border-l font-bold min-w-[50px] text-center">STN</th>` : ''}
                    </tr>
                </thead>
                <tbody class="${isExport ? '' : 'divide-y '}${borderClass} ${tbodyClass}">
        `;

        let validRowIndex = 0;
        schedule.rows.forEach(row => {
            if (!row.STATION || row.STATION.toLowerCase().includes('updated')) return;
            if (isVariantStationName(row.STATION)) return; 
            const cleanStation = row.STATION.replace(' STATION', '');
            const shownStation = timetableStationName(cleanStation);
            let hasData = false;
            sortedCols.forEach(col => { if (row[col] && row[col] !== "-" && row[col] !== "") hasData = true; });
            if (!hasData) return;

            const isSelectedRow = (!isExport && row.STATION === selectedStation);
            const isZebra = (validRowIndex % 2 === 1);
            const rowDisr = disruptedRows.get(normalizeStationName(row.STATION));
            const cancelledCols = new Set();
            if (rowDisr) {
                if (disruptionIsAllDay(rowDisr)) {
                    sortedCols.forEach((col) => cancelledCols.add(col));
                } else {
                    sortedCols.forEach((col) => {
                        if (disruptionAppliesToTime(rowDisr, row[col])) cancelledCols.add(col);
                    });
                }
            }
            const isDisruptedRow = cancelledCols.size > 0;
            const shadeWholeRow = !!(rowDisr && disruptionIsAllDay(rowDisr) && isDisruptedRow);
            let currentStickyCellClass = stickyCellClass;
            
            if (isDisruptedRow && !isExport) {
                currentStickyCellClass = 'nt-station-col bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400';
            } else if (isSelectedRow) {
                currentStickyCellClass = isExport ? 'nt-station-col' : 'nt-station-col nt-selected-wash border-gray-300 dark:border-gray-700';
            } else if (isZebra && !isExport) {
                currentStickyCellClass = 'nt-station-col bg-gray-200 dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white';
            }

            let rowClass = '';
            if (!isExport) {
                if (shadeWholeRow) rowClass = 'bg-gray-100 dark:bg-gray-800';
                else if (isSelectedRow) rowClass = 'nt-selected-wash';
                else if (isZebra) rowClass = 'bg-gray-200 dark:bg-gray-700';
                else rowClass = 'bg-gray-100 dark:bg-gray-800';
            }
            if (isZebra && isExport) rowClass += ' export-zebra';
            if (shadeWholeRow && isExport) rowClass += ' export-disrupted-row';
            const disrRowAttrs = (!isExport && isDisruptedRow)
                ? ` data-disr-open="1" data-disr-id="${escapeHTML(String(rowDisr.id || ''))}" tabindex="0" role="button" aria-label="Service incident at ${escapeHTML(shownStation)}"`
                : '';

            html += `
                <tr class="${rowClass.trim()}"${isSelectedRow ? ' id="grid-selected-row"' : ''}${disrRowAttrs}>
                    <td class="sticky left-0 z-10 ${currentStickyCellClass} ${paddingClass} border-r font-bold ${stationCellWidth} ${isExport ? '' : 'nt-station-scroll-shade'} border-b text-left pl-3">${isExport ? shownStation : `<div class="w-max max-w-[140px] truncate">${shownStation}</div>`}</td>
                    ${sortedCols.map((col, i) => {
                        let val = row[col] || "-";
                        const expressSkip = isExpressSkip(val);
                        if (expressSkip) {
                            val = isExport
                                ? '<span class="nt-expr" style="color:#7f1d1d;">EXPR</span>'
                                : `<button type="button" class="nt-expr-btn text-[10px] font-black tracking-wide text-[#7f1d1d] dark:text-red-400 underline decoration-dotted focus:outline-none" data-expr-skip="1" data-expr-station="${escapeHTML(shownStation)}" data-expr-train="${escapeHTML(String(col))}" aria-label="Train ${escapeHTML(String(col))} does not stop at ${escapeHTML(shownStation)}">EXPR</button>`;
                        } else if (val !== "-") {
                            if (isRealTime(val)) {
                                const parts = String(val).trim().split(':');
                                val = `${parts[0]}:${parts[1]}`;
                            } else {
                                val = "-";
                            }
                        }

                        const isHighlight = i === activeColIndex;
                        const exclusionType = isTrainExcluded(col, routeId, dayIdx, isExport ? 'export' : 'grid');
                        const paintExclusion = !!exclusionType && (!isExport || exclusionShowsOnExport(col, routeId, dayIdx));

                        let cellClass = `${paddingClass} text-center border-r ${borderClass} border-b`;
                        
                        if (val !== "" && val !== "-") {
                            cellClass += isExport ? " font-mono font-bold" : " font-mono font-medium";
                            if (paintExclusion && exclusionType === 'special') {
                                if (isExport) cellClass += " export-spl-cell";
                                else cellClass += " text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-900/20 opacity-95 font-bold";
                            } else if (paintExclusion) {
                                if (isExport) cellClass += " export-banned-cell";
                                else cellClass += " text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20 opacity-50 font-normal";
                            } else if (cancelledCols.has(col)) {
                                if (isExport) cellClass += " export-disrupted-cell";
                                else cellClass += " text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 opacity-50 line-through font-normal";
                            } else {
                                if (!isExport) {
                                    cellClass += " text-gray-900 dark:text-gray-200";
                                    if (isHighlight) cellClass += " nt-selected-wash font-bold";
                                }
                            }
                        } else { 
                            if (paintExclusion && exclusionType === 'special') {
                                if (isExport) cellClass += " export-spl-cell";
                                else cellClass += " bg-green-50 dark:bg-green-900/10";
                            } else if (paintExclusion) {
                                if (isExport) cellClass += " export-banned-cell";
                                else cellClass += " bg-red-50 dark:bg-red-900/10";
                            } else if (cancelledCols.has(col)) {
                                if (isExport) cellClass += " export-disrupted-cell";
                                else cellClass += " text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 opacity-50";
                            } else if (!isExport) {
                                cellClass += " text-gray-300 dark:text-gray-700";
                                if (isHighlight) cellClass += " nt-selected-wash";
                            }
                        }
                        
                        if (isExport && val === "-") val = "";

                        const exclCellAttrs = (!isExport && paintExclusion && exclusionType !== 'special')
                            ? ` data-excl-open="1" data-excl-route="${escapeHTML(String(routeId || ''))}" data-excl-train="${escapeHTML(String(col || ''))}" data-excl-day="${Number(dayIdx)}"`
                            : '';
                        const colProvisional = isTrainProvisional(col, routeId, dayIdx, schedule, isExport ? 'export' : 'grid');
                        const provCellAttrs = (!isExport && colProvisional && !paintExclusion)
                            ? ` data-prov-open="1" data-prov-train="${escapeHTML(String(col || ''))}"`
                            : '';
                        const kempCellAttrs = (!isExport && kempIds.has(String(col)) && !paintExclusion && !colProvisional)
                            ? ` data-kemp-open="1" data-kemp-train="${escapeHTML(String(col || ''))}"${kempFromAttr}`
                            : '';
                        const viaForCol = variantByTrain[String(col)] || '';
                        const viaCellAttrs = (!isExport && viaForCol && !paintExclusion && !kempIds.has(String(col)) && !colProvisional)
                            ? ` data-via-open="1" data-via-train="${escapeHTML(String(col || ''))}" data-via-route="${escapeHTML(viaForCol)}"`
                            : '';
                        
                        return `<td class="${cellClass}"${exclCellAttrs}${provCellAttrs}${kempCellAttrs}${viaCellAttrs}>${val}</td>`;
                    }).join('')}
                    ${showRightAnchor ? `<td class="right-anchor-col ${paddingClass} border-l border-b font-mono font-bold text-center text-[10px] sm:text-xs">${getAbbrev(cleanStation)}</td>` : ''}
                </tr>
            `;
            validRowIndex++;
        });

        html += `</tbody></table>`;
        return html;
    },

    /**
     * Saturday / holiday grid for routes with no weekend timetable:
     * active weekday stations only + compact notice above a single-column table.
     */
    _buildNoSaturdayGridHTML: (weekdaySchedule, routeName = '', routeId = '', dayType = 'saturday', holidayName = '') => {
        if (!weekdaySchedule?.rows?.length) {
            return `<div class="flex items-center justify-center h-full p-6 text-center text-sm text-gray-500">No station list available.</div>`;
        }

        const skipKeys = new Set(['STATION', weekdaySchedule.stationColumnName, 'stationColumnName'].filter(Boolean));
        const headerCols = Array.isArray(weekdaySchedule.headers)
            ? weekdaySchedule.headers.filter((h) => h && !skipKeys.has(h))
            : [];
        const rowHasData = (row) => {
            const cols = headerCols.length
                ? headerCols
                : Object.keys(row || {}).filter((k) => !skipKeys.has(k));
            return cols.some((col) => row[col] && row[col] !== '-' && row[col] !== '');
        };

        const stations = [];
        const stationOnly = !weekdaySchedule.rows.some((row) => rowHasData(row));
        weekdaySchedule.rows.forEach((row) => {
            if (!row.STATION || String(row.STATION).toLowerCase().includes('updated')) return;
            if (!stationOnly && !rowHasData(row)) return;
            const clean = Renderer._applyUIIntercepts(String(row.STATION).replace(/ STATION/gi, '').trim());
            if (clean && !stations.includes(clean)) stations.push(clean);
        });

        const copy = saturdayNoServiceCopy(routeId || '', dayType || 'saturday', holidayName || '');
        const noticeBody = copy?.body
            || `Metrorail does not run Saturday or public-holiday trains on this route${routeName ? ` (${formatRouteLabelPlain(String(routeName))})` : ''}.`;

        const stationRows = stations.map((name, i) => {
            const isZebra = i % 2 === 1;
            const rowClass = isZebra ? 'bg-gray-50 dark:bg-gray-800/40' : '';
            const stationBg = isZebra
                ? 'nt-station-col bg-gray-200 dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white'
                : 'nt-station-col bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white';
            return `<tr class="${rowClass}">
                <td class="sticky left-0 z-10 ${stationBg} py-2.5 px-3 pl-3 border-r border-b font-bold text-xs w-0 nt-station-scroll-shade text-left"><div class="w-max max-w-[140px] truncate">${escapeHTML(name)}</div></td>
            </tr>`;
        }).join('');

        return `
            <div class="w-full h-full overflow-auto">
                <div class="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-3 mx-3 my-3 text-[11px] sm:text-xs text-blue-800 dark:text-blue-300 font-medium shadow-sm rounded-r">
                    <p class="leading-relaxed">${escapeHTML(noticeBody)}</p>
                    <div class="mt-2 flex flex-wrap gap-2">
                    <button type="button" id="grid-switch-weekday-btn" class="inline-flex items-center justify-center px-3 py-1.5 rounded-md bg-white dark:bg-gray-800 border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 text-[11px] font-bold shadow-sm focus:outline-none">
                        Switch to Mon - Fri
                    </button>
                    <button type="button" id="grid-plan-trip-btn" class="inline-flex items-center justify-center px-3 py-1.5 rounded-md bg-blue-600 text-white text-[11px] font-bold shadow-sm focus:outline-none">
                        Plan this trip
                    </button>
                    </div>
                </div>
                <table class="w-full text-xs text-left border-collapse bg-white dark:bg-gray-900">
                    <thead class="text-[10px] uppercase bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-200 sticky top-0 z-20 shadow-sm">
                        <tr>
                            <th class="nt-station-col sticky left-0 z-30 bg-gray-200 dark:bg-gray-700 border-gray-300 dark:border-gray-600 py-2.5 px-3 pl-3 border-b border-r font-bold w-0 nt-station-scroll-shade text-left"><div class="w-max max-w-[140px] truncate">Station</div></th>
                        </tr>
                    </thead>
                    <tbody class="divide-y border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900">
                        ${stationRows || `<tr><td class="p-6 text-center text-gray-500">No stations found.</td></tr>`}
                    </tbody>
                </table>
            </div>`;
    },

    // --- 4. CHANGELOG & EMOJI CORES ---

    _toTitleCase: (str) => {
        if (!str) return '';
        return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase());
    },
    
    _getDotColor: (colorClass) => {
        const swatch = lineSwatchClass(colorClass, 'bg');
        return `${swatch} shadow-sm`;
    },

    _applyUIIntercepts: (stationName) => {
        if (!stationName) return '';
        let name = stationName.replace(/ STATION/gi, '').trim();
        const upperName = name.toUpperCase();
        if (upperName === 'DURBAN YARD') return 'Durban';
        return sheetStationTitle(name);
    },

    // Public What's New list. Renders CHANGELOG_DATA. Commuter-visible
    // benefits only. Never inject admin, Dev Hub, Alerts, Trains near me,
    // community chat, or other hidden-test copy here.
    renderChangelogModal: (changelogData) => {
        if (typeof document === 'undefined') return;
        const sidenav = document.getElementById('sidenav');
        const overlay = document.getElementById('sidenav-overlay');
        if (sidenav && sidenav.classList.contains('open')) {
            sidenav.classList.remove('open', 'translate-x-0');
            sidenav.classList.add('translate-x-full');
            if (overlay) {
                overlay.classList.add('opacity-0');
                overlay.classList.add('hidden');
            }
            document.body.classList.remove('sidenav-open', 'modal-active');
        }

        try { history.pushState({ modal: 'changelog' }, '', '#changelog'); } catch (e) {}

        let modal = document.getElementById('changelog-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'changelog-modal';
            modal.className = 'fixed inset-0 bg-black bg-opacity-70 z-[140] hidden flex items-center justify-center p-4 backdrop-blur-sm transition-opacity duration-300';
            modal.innerHTML = `
                <div class="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl p-0 overflow-hidden transform transition-all scale-95 flex flex-col max-h-[min(85dvh,calc(100dvh-2rem))]">
                    <div class="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center bg-gray-50 dark:bg-gray-900 shrink-0">
                        <div>
                            <h3 class="font-bold text-lg text-gray-900 dark:text-white">What's New</h3>
                            <p class="changelog-app-version mt-0.5 font-mono text-[11px] font-black tracking-widest text-gray-400">${escapeHTML(APP_VERSION)}</p>
                        </div>
                        <button type="button" onclick="if(window.closeSmoothModal) closeSmoothModal('changelog-modal'); else history.back();" class="text-gray-500 hover:text-gray-900 dark:hover:text-white p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition">
                            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                        </button>
                    </div>
                    <div class="p-6 overflow-y-auto flex-grow space-y-6 min-h-0" id="changelog-list"></div>
                    <div class="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-center shrink-0">
                        <button type="button" id="changelog-got-it" onclick="if(window.closeSmoothModal) closeSmoothModal('changelog-modal'); else history.back();" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg shadow-md transition-colors">Got it</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const versionEl = modal.querySelector('.changelog-app-version');
        if (versionEl) versionEl.textContent = APP_VERSION;

        const listContainer = document.getElementById('changelog-list');
        if (listContainer) {
            const entryMarkup = (entry, index, previousDate = '') => {
                const isLatest = index === 0;
                const verId = entry.id || String(entry.version || '').split('<')[0].trim().replace(/\s+/g, '_');
                const titleHtml = entry.title
                    ? `<br><span class="text-sm text-blue-600 dark:text-blue-400">${sanitizeWhatsNewText(entry.title)}</span>`
                    : '';
                const features = (entry.features || []).slice(0, 5).map(sanitizeWhatsNewText);
                const date = String(entry.date || '');
                const showDate = !!date && date !== previousDate;
                return `
                    <div class="relative pl-4 border-l-2 ${isLatest ? 'border-blue-500' : 'border-gray-300 dark:border-gray-700'}">
                        ${isLatest ? '<span class="absolute -left-[5px] top-0 w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-100 dark:ring-blue-900"></span>' : '<span class="absolute -left-[5px] top-0 w-2.5 h-2.5 rounded-full bg-gray-300 dark:bg-gray-700"></span>'}
                        <div class="mb-1 flex items-baseline justify-between gap-2">
                            <h4 class="font-bold text-gray-900 dark:text-white ${isLatest ? 'text-lg' : 'text-sm'}">${verId}${titleHtml}</h4>
                            ${showDate ? `<span class="text-xs text-gray-500 dark:text-gray-400 font-mono shrink-0">${date}</span>` : ''}
                        </div>
                        <ul class="space-y-2">
                            ${features.map(f => `<li class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">${f}</li>`).join('')}
                        </ul>
                    </div>`;
            };
            listContainer.innerHTML = '';
            listContainer.scrollTop = 0;
            if (!changelogData || changelogData.length === 0) {
                listContainer.innerHTML = '<p class="text-center text-gray-500 italic">No updates found.</p>';
            } else {
                const firstCount = 6;
                const first = changelogData.slice(0, firstCount);
                listContainer.innerHTML = first.map((entry, index) => entryMarkup(entry, index, index > 0 ? String(first[index - 1]?.date || '') : '')).join('');
                const rest = changelogData.slice(firstCount);
                if (rest.length) {
                    const more = document.createElement('button');
                    more.type = 'button';
                    more.id = 'changelog-show-earlier';
                    more.className = 'w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-sm font-bold text-blue-600 dark:text-blue-400 py-2.5';
                    more.textContent = 'Show earlier updates';
                    let shown = firstCount;
                    more.addEventListener('click', () => {
                        const batch = rest.slice(shown - firstCount, shown - firstCount + 8);
                        const start = shown;
                        more.insertAdjacentHTML('beforebegin', batch.map((entry, index) => {
                            const absolute = start + index;
                            const previousDate = absolute > 0 ? String(changelogData[absolute - 1]?.date || '') : '';
                            return entryMarkup(entry, absolute, previousDate);
                        }).join(''));
                        shown += batch.length;
                        if (shown >= changelogData.length) more.remove();
                    });
                    listContainer.appendChild(more);
                }
            }
        }

        if (typeof window !== 'undefined' && window.openSmoothModal) {
            window.openSmoothModal('changelog-modal');
        } else {
            modal.classList.remove('hidden');
        }
    }
};

Renderer.fitGridStatusTags = fitGridStatusTags;

// --- 5. CANVAS GRID EXPORT & SOCIAL SHARE SHIELD ---

const HTML2CANVAS_SRC = '/js/html2canvas.min.js';
const HTML2CANVAS_INTEGRITY = 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H';
const HTML2CANVAS_WAIT_MS = 20000;

function loadTimetableImageLibrary() {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = HTML2CANVAS_SRC;
        script.integrity = HTML2CANVAS_INTEGRITY;
        let settled = false;
        const finish = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (err) reject(err);
            else resolve();
        };
        const timer = setTimeout(() => finish(new Error('timeout')), HTML2CANVAS_WAIT_MS);
        script.onload = () => finish(typeof window.html2canvas === 'function' ? null : new Error('missing'));
        script.onerror = () => finish(new Error('load'));
        document.head.appendChild(script);
    });
}

const EXPORT_PAINT_PROPS = [
    'display', 'flexDirection', 'justifyContent', 'alignItems', 'alignSelf', 'flexWrap',
    'textAlign', 'textTransform', 'fontSize', 'fontWeight', 'fontFamily', 'letterSpacing',
    'lineHeight', 'color', 'backgroundColor', 'width', 'minWidth', 'maxWidth',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
    'whiteSpace', 'boxSizing', 'verticalAlign', 'opacity',
];

/** Freeze the laid-out sheet into inline styles so a missed stylesheet cannot crush the download. */
function freezeExportPaint(root) {
    if (!root || typeof getComputedStyle !== 'function') return;
    const nodes = [root, ...root.querySelectorAll('*')];
    nodes.forEach((el) => {
        if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) return;
        const computed = getComputedStyle(el);
        EXPORT_PAINT_PROPS.forEach((prop) => {
            const value = computed[prop];
            if (value) el.style[prop] = value;
        });
    });
}

function startCreatingTimetableToast() {
    let dots = 1;
    const paint = () => {
        const message = `Creating your timetable image${'.'.repeat(dots)}`;
        if (typeof showToast === 'function') {
            showToast(message, 'info', 0, '', { untilDismiss: true, force: true, refresh: true });
        }
    };
    paint();
    const timer = window.setInterval(() => {
        dots = dots === 3 ? 1 : dots + 1;
        const span = document.querySelector('#toast span');
        if (span && document.getElementById('toast')?.classList.contains('show')) {
            span.textContent = `Creating your timetable image${'.'.repeat(dots)}`;
            return;
        }
        paint();
    }, 420);
    return () => window.clearInterval(timer);
}

export async function takeGridSnapshot(direction = 'A', dayType = 'weekday') {
    if (typeof window === 'undefined') return;
    if (typeof triggerHaptic === 'function') triggerHaptic(); 

    if (typeof window.html2canvas === 'undefined') {
        if (typeof showToast === 'function') showToast('Preparing your timetable image...', 'info', 1500);
        try {
            await loadTimetableImageLibrary();
        } catch(e) {
            const slow = e && e.message === 'timeout';
            if (typeof showToast === 'function') {
                showToast(slow
                    ? 'The timetable image took too long. Try again when the network is better.'
                    : 'Could not prepare the timetable image.', 'error', 4000, '', { force: true });
            }
            return;
        }
    }

    const stopCreatingToast = startCreatingTimetableToast();

    const activeRouteId = $currentRouteId.get();
    const route = ROUTES[activeRouteId];
    if (!route) {
        stopCreatingToast();
        return;
    }

    const selectedDay = dayType || 'weekday';
    const exportMode = effectiveRouteSheetMode(route, selectedDay);
    // Resolve weekday / saturday / pub / sunday / special cache slots.
    const keyA = scheduleCacheSlot(selectedDay, route.region, 'a', route);
    const keyB = scheduleCacheSlot(selectedDay, route.region, 'b', route);
    const firebaseKeyA = routeSheetKeyForDay(route, selectedDay, 'a') || route.sheetKeys?.[keyA];
    const firebaseKeyB = routeSheetKeyForDay(route, selectedDay, 'b') || route.sheetKeys?.[keyB];
    const schedA = $schedules.get()?.[keyA];
    const schedB = $schedules.get()?.[keyB];

    const bgColor = '#ffffff'; 
    const textColor = '#111827'; 
    const borderColor = '#e5e7eb'; 
    const accentColor = '#2563eb';
    const mutedColor = '#6b7280';
    const tableHeaderBg = '#f1f5f9'; 
    const headerTextColor = '#1e293b'; 
    const cellBg = '#ffffff';
    const zebraBg = '#eff6ff'; 

    let dummyDayIdx = (selectedDay === 'weekday' || selectedDay === 'sunday') ? 1 : 6;

    let hasExceptions = false;
    const checkExclusions = (sched) => {
        if (!sched || !sched.headers) return;
        const trainCols = sched.headers.slice(1).filter(header => /^\d{4}[a-zA-Z]*$/.test(header.trim()));
        for (const t of trainCols) {
            if (exclusionShowsOnExport(t, activeRouteId, dummyDayIdx)) {
                hasExceptions = true;
                break;
            }
        }
    };
    checkExclusions(schedA);
    checkExclusions(schedB);

    const exportContainer = document.createElement('div');
    exportContainer.style.position = 'fixed';
    exportContainer.style.left = '-9999px';
    exportContainer.style.top = '0';
    exportContainer.style.width = 'auto'; 
    exportContainer.style.minWidth = '800px'; 
    exportContainer.style.padding = '10px 20px 20px';
    exportContainer.style.fontFamily = 'system-ui, sans-serif';
    exportContainer.style.backgroundColor = bgColor;
    exportContainer.style.color = textColor;
    
    exportContainer.classList.remove('dark');
    exportContainer.style.colorScheme = 'light';
    exportContainer.style.setProperty('--nt-border', borderColor);

    const destAName = Renderer._applyUIIntercepts(route.destA).toUpperCase();
    const destBName = Renderer._applyUIIntercepts(route.destB).toUpperCase();
    const dateText = new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
    const scheduleTypeLabel = String(keyA || '').startsWith('scaled_')
        ? 'SCALED'
        : (exportMode === 'special'
            ? 'SPECIAL'
            : (exportMode === 'sunday'
                ? 'SUNDAY'
                : (selectedDay === 'weekday' || selectedDay === 'sunday'
                    ? 'WEEKDAY'
                    : (selectedDay === 'public_holiday' ? 'PUBLIC HOLIDAY'
                        : (selectedDay === 'saturday' ? 'SATURDAY' : 'WEEKEND')))));
    const finalScheduleTypeLabel = hasExceptions ? `AMENDED ${scheduleTypeLabel}` : scheduleTypeLabel;
    
    const displayRouteName = formatRouteLabelPlain(route.name);
    const corridorEnds = displayRouteName.split('↔').map((part) => part.trim()).filter(Boolean);
    const exportBiArrow = `<span style="display:inline-block;vertical-align:middle;line-height:1;font-size:1.15em;font-weight:700;letter-spacing:0;margin:0 0.28em;font-family:Arial,sans-serif;position:relative;top:-0.06em;">↔</span>`;
    const corridorTitle = corridorEnds.length >= 2
        ? `${escapeHTML(corridorEnds[0])}${exportBiArrow}${escapeHTML(corridorEnds[1])} CORRIDOR`
        : `${escapeHTML(displayRouteName)} CORRIDOR`;
    
    let effectiveDateText = "";
    if (schedA && schedA.lastUpdated) {
        effectiveDateText = schedA.lastUpdated.replace(/^last updated[:\s-]*/i, '').trim();
    }
    
    let exportGridNoticeHtml = '';
    const globalExclData = $globalExclusions.get();
    if (globalExclData && globalExclData[activeRouteId] && globalExclData[activeRouteId]['_grid_notice']) {
        const noticeNode = globalExclData[activeRouteId]['_grid_notice'];
        const noticeText = noticeNode.text;
        if (noticeText && noticeText.trim() !== '' && noticeNode.showOnExport !== false && gridNoticeShowsOnDay(noticeNode, selectedDay)) {
            const cleanText = escapeHTML(noticeText);
            exportGridNoticeHtml = `
                <div class="nt-export-note" style="background-color:#fff7ed;border-left:5px solid #c2410c;margin:12px 0 0;font-size:15px;color:#9a3412;border-radius:0 6px 6px 0;box-shadow:0 1px 2px rgba(0,0,0,0.05);display:table;width:100%;min-height:44px;box-sizing:border-box;">
                    <div style="display:table-cell;vertical-align:middle;text-align:center;padding:8px 14px;font-weight:600;line-height:1.25;">
                        <span style="font-weight:900;letter-spacing:0.04em;color:#c2410c;">NOTE:</span> ${cleanText}
                    </div>
                </div>
            `;
        }
    }

    const htmlA = schedA 
        ? Renderer._buildGridHTML(schedA, firebaseKeyA || keyA, activeRouteId, dummyDayIdx, false, true, selectedDay) 
        : `<div class="p-8 text-center italic border rounded" style="color:${mutedColor}; border-color:${borderColor}">No service scheduled for this direction.</div>`;
        
    const htmlB = schedB 
        ? Renderer._buildGridHTML(schedB, firebaseKeyB || keyB, activeRouteId, dummyDayIdx, false, true, selectedDay) 
        : `<div class="p-8 text-center italic border rounded" style="color:${mutedColor}; border-color:${borderColor}">No service scheduled for this direction.</div>`;
    const primaryDirection = routePrimaryGridDirection(route);
    const primarySection = primaryDirection === 'B'
        ? { from: destAName, to: destBName, html: htmlB }
        : { from: destBName, to: destAName, html: htmlA };
    const returnSection = primaryDirection === 'B'
        ? { from: destBName, to: destAName, html: htmlA }
        : { from: destAName, to: destBName, html: htmlB };

    exportContainer.innerHTML = `
        <div class="mb-3 border-b-4 pb-2" style="border-bottom:4px solid ${accentColor};margin:0 0 12px;padding:0 0 8px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;">
                <div style="min-width:0;">
                    <h1 style="color:${accentColor};font-size:36px;font-weight:900;text-transform:uppercase;letter-spacing:-0.025em;line-height:1;margin:0;">COMMUTER NOTICE</h1>
                    <h2 style="color:#000000;font-size:20px;font-weight:700;text-transform:uppercase;line-height:1.25;margin:4px 0 0;">${corridorTitle}</h2>
                </div>
                <div style="text-align:right;flex-shrink:0;">
                    <div style="color:${textColor};font-size:24px;font-weight:700;line-height:1;text-transform:uppercase;">${finalScheduleTypeLabel} TIMETABLE</div>
                    ${effectiveDateText ? `<div style="color:${mutedColor};font-size:14px;font-weight:700;text-transform:uppercase;line-height:1.25;margin-top:4px;">EFFECTIVE FROM: ${effectiveDateText}</div>` : ''}
                </div>
            </div>
        </div>

        <div class="mb-4">
            <div class="nt-export-direction nt-export-direction--primary border-l-4" style="background-color:#eaf2ff;border-left:4px solid ${accentColor};padding:10px 12px 12px;box-sizing:border-box;">
                <h3 class="nt-export-route-title font-bold uppercase" style="color:${textColor};margin:0;padding:0;letter-spacing:0.015em;font-size:22px;line-height:22px;height:auto;white-space:nowrap;display:block;text-align:left;text-transform:uppercase;font-weight:700;">${primarySection.from} ➔ ${primarySection.to}</h3>
            </div>
            <div class="schedule-table-wrapper">
                ${primarySection.html}
            </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:center;margin:12px 0;opacity:0.5;">
            <div style="height:1px;width:100%;background-color:${borderColor};"></div>
            <span style="padding:0 16px;font-size:12px;font-weight:700;text-transform:uppercase;color:${mutedColor};white-space:nowrap;">RETURN SERVICE</span>
            <div style="height:1px;width:100%;background-color:${borderColor};"></div>
        </div>

        <div class="mb-8">
            <div class="nt-export-direction nt-export-direction--return border-l-4" style="background-color:#eaf2ff;border-left:4px solid ${accentColor};padding:10px 12px 12px;box-sizing:border-box;">
                <h3 class="nt-export-route-title font-bold uppercase" style="color:${textColor};margin:0;padding:0;letter-spacing:0.015em;font-size:22px;line-height:22px;height:auto;white-space:nowrap;display:block;text-align:left;text-transform:uppercase;font-weight:700;">${returnSection.from} ➔ ${returnSection.to}</h3>
            </div>
            <div class="schedule-table-wrapper">
                ${returnSection.html}
            </div>
        </div>

        ${exportGridNoticeHtml}

        <div class="nt-export-footer mt-6 rounded-lg relative" style="position:relative;background-color:${tableHeaderBg};border:1px solid ${borderColor};padding:14px 16px 10px;margin-top:24px;border-radius:8px;">
            <span class="nt-export-version" style="position:absolute;top:4px;right:16px;color:#9ca3af;font-size:8px;font-weight:600;letter-spacing:0.05em;line-height:1;">${escapeHTML(String(APP_VERSION || '').split(' - ')[0])}</span>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;">
                <div style="display:flex;flex-direction:column;gap:2px;text-align:left;">
                    <span style="color:#4b5563;font-size:13px;line-height:1.2;font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">GENERATED: ${dateText}</span>
                    <span style="color:#374151;font-size:15px;line-height:1.2;font-weight:900;">Data Source: PRASA / Metrorail</span>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;text-align:right;gap:2px;">
                    <span style="color:${accentColor};font-size:24px;font-weight:900;letter-spacing:-0.025em;line-height:1;">NextTrain.co.za</span>
                    <span style="color:#6b7280;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;">Unofficial Guide • Not affiliated with PRASA</span>
                </div>
            </div>
        </div>
    `;

    const tables = exportContainer.querySelectorAll('table');
    tables.forEach(t => {
        t.style.width = '100%';
        t.style.borderCollapse = 'collapse';
        
        const isCompact = t.classList.contains('export-compact');
        
        t.querySelectorAll('th').forEach(headerCell => {
            headerCell.style.position = 'relative'; 
            headerCell.style.backgroundColor = tableHeaderBg;
            headerCell.style.color = headerTextColor;
            headerCell.style.setProperty('border', '0', 'important');
            headerCell.style.setProperty('border-right', `1px solid ${borderColor}`, 'important');
            headerCell.style.setProperty('border-bottom', `1px solid ${borderColor}`, 'important');
            headerCell.style.boxShadow = 'none';
            headerCell.style.padding = isCompact ? '4px 3px 11px' : '4px 6px 12px'; 
            headerCell.style.fontSize = isCompact ? '17px' : '18px';
            headerCell.style.fontWeight = headerCell.querySelector('.nt-grid-train-id') ? '400' : '900';
            headerCell.style.textAlign = 'center';
            headerCell.style.verticalAlign = 'middle';
            headerCell.style.lineHeight = '1';
            headerCell.style.whiteSpace = 'nowrap';
            if (isCompact) headerCell.style.letterSpacing = '-0.5px';
            headerCell.querySelectorAll('.nt-grid-train-id').forEach((idEl) => {
                idEl.style.fontFamily = 'system-ui, -apple-system, "Segoe UI", sans-serif';
                idEl.style.fontWeight = '400';
                idEl.style.fontSize = isCompact ? '17px' : '18px';
                idEl.style.letterSpacing = 'normal';
                idEl.style.lineHeight = '21px';
                idEl.style.color = '#0f172a';
            }); 
        });
        
        t.querySelectorAll('td').forEach(td => {
            td.style.setProperty('border', '0', 'important');
            td.style.setProperty('border-right', `1px solid ${borderColor}`, 'important');
            td.style.setProperty('border-bottom', `1px solid ${borderColor}`, 'important');
            td.style.padding = isCompact ? '3px 2.5px 9px' : '3px 6px 10px'; 
            td.style.color = textColor;
            td.style.fontSize = isCompact ? '13.5px' : '15px'; 
            td.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
            td.style.textAlign = 'center';
            td.style.verticalAlign = 'middle';
            td.style.lineHeight = '1';
            td.style.whiteSpace = 'nowrap';
            td.style.fontWeight = '700'; 
            td.style.backgroundColor = cellBg;
            td.style.boxShadow = 'none';
            if (isCompact) td.style.letterSpacing = '-0.5px'; 
        });
        t.querySelectorAll('.nt-expr').forEach((el) => {
            el.style.color = '#7f1d1d';
        });

        t.querySelectorAll('th.export-spl-col').forEach(headerCell => {
            headerCell.style.backgroundColor = '#f0fdf4'; 
            headerCell.style.color = '#166534'; 
        });
        t.querySelectorAll('th.export-banned-col').forEach(headerCell => {
            headerCell.style.backgroundColor = '#fef2f2'; 
            headerCell.style.color = '#991b1b';
            headerCell.style.verticalAlign = 'middle';
        });
        t.querySelectorAll('th.export-note-col').forEach(headerCell => {
            // Zebra rows are already #eff6ff. Blue-100 keeps the note tag
            // visible the way NO SVC's #fef2f2 sits off the zebra.
            headerCell.style.backgroundColor = '#dbeafe';
            headerCell.style.color = '#1e40af';
            headerCell.style.verticalAlign = 'middle';
        });
        t.querySelectorAll('td.export-spl-cell').forEach(td => {
            td.style.backgroundColor = '#f0fdf4';
            td.style.color = '#15803d'; 
            td.style.fontWeight = '800';
        });
        t.querySelectorAll('td.export-banned-cell').forEach(td => {
            td.style.backgroundColor = '#fef2f2';
            td.style.color = '#ef4444'; 
            td.style.opacity = '0.5'; 
        });
        t.querySelectorAll('tr.export-zebra td:not(.export-spl-cell):not(.export-banned-cell):not(.export-disrupted-cell)').forEach(td => {
            td.style.backgroundColor = zebraBg;
        });

        t.querySelectorAll('tr.export-disrupted-row td, td.export-disrupted-cell').forEach(td => {
            td.style.backgroundColor = '#f3f4f6';
            td.style.color = '#9ca3af';
            td.style.opacity = '0.7';
        });

        t.querySelectorAll('.right-anchor-header').forEach(headerCell => {
            headerCell.style.setProperty('background-color', '#e2e8f0', 'important');
            headerCell.style.setProperty('color', '#475569', 'important');
            headerCell.style.letterSpacing = 'normal';
            headerCell.style.padding = '4px 6px 12px';
        });

        t.querySelectorAll('.right-anchor-col').forEach(td => {
            td.style.setProperty('background-color', '#f1f5f9', 'important');
            td.style.setProperty('color', '#64748b', 'important');
            td.style.fontWeight = '800';
            td.style.fontSize = '13px';
            td.style.letterSpacing = 'normal';
            td.style.padding = '3px 6px 10px';
        });

        t.querySelectorAll('.sticky').forEach(el => {
            el.style.position = 'static';
            el.classList.remove('sticky');
        });
        
        t.querySelectorAll('th:first-child, td:first-child').forEach(cell => {
            cell.style.textAlign = 'left';
            cell.style.paddingLeft = '12px';
            cell.style.paddingRight = '12px';
            cell.style.letterSpacing = 'normal';
        });

        t.querySelectorAll('td:first-child').forEach(td => {
            td.style.fontFamily = 'system-ui, -apple-system, sans-serif';
            td.style.fontWeight = '800';
            td.style.color = '#1f2937';
        });
    });

    document.body.appendChild(exportContainer);

    try {
        await new Promise(r => setTimeout(r, 100));

        fitGridStatusTags(exportContainer);
        const sheetWidth = Math.max(exportContainer.scrollWidth, exportContainer.offsetWidth, 800);
        exportContainer.style.width = `${sheetWidth}px`;
        exportContainer.querySelectorAll('.nt-export-route-title').forEach((title) => {
            const section = title.closest('.mb-4, .mb-8');
            const table = section?.querySelector('table');
            const available = Math.max(table?.offsetWidth || 0, title.parentElement?.clientWidth || 0);
            if (!available) return;
            let size = 22;
            title.style.fontSize = `${size}px`;
            title.style.lineHeight = `${size}px`;
            title.style.height = 'auto';
            title.style.display = 'block';
            while (size > 13 && title.scrollWidth > available - 24) {
                size -= 1;
                title.style.fontSize = `${size}px`;
                title.style.lineHeight = `${size}px`;
            }
        });

        freezeExportPaint(exportContainer);
        const canvas = await window.html2canvas(exportContainer, {
            scale: 2,
            backgroundColor: bgColor,
            logging: false,
            useCORS: true,
            width: sheetWidth,
            windowWidth: sheetWidth,
            height: exportContainer.scrollHeight,
            windowHeight: exportContainer.scrollHeight,
        });

        canvas.toBlob(async (blob) => {
            const timestampStr = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 12); 
            const fileName = `Schedule_${route.name.replace(/\s|<->/g,'_').replace(/_+/g, '_')}_${selectedDay}_${timestampStr}.png`;
            const file = new File([blob], fileName, { type: "image/png" });

            window._pendingShareFile = file;
            window._pendingShareText = `Commuter Notice: ${formatRouteLabelPlain(route.name)} (${selectedDay})`;

            try {
                await downloadImageFile(file);
            } catch (err) {
                console.error(err);
                stopCreatingToast();
                if (typeof showToast === 'function') showToast("Snapshot failed.", "error");
                if (document.body.contains(exportContainer)) document.body.removeChild(exportContainer);
                return;
            }

            const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
            const shareBtnHTML = canShare
                ? `<button onclick="triggerNoticeShare()" class="inline-flex items-center gap-1 bg-white text-blue-600 px-2 py-1 rounded text-[10px] font-bold shadow-sm hover:bg-gray-100 transition-colors whitespace-nowrap border border-gray-200"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M16 8l-4-4m0 0L8 8m4-4v12"></path></svg>Share</button>`
                : '';

            stopCreatingToast();
            if (typeof showToast === 'function') {
                showToast("Saved to gallery", "success", 8000, shareBtnHTML);
            }
            
            if (typeof trackAnalyticsEvent === 'function') {
                trackAnalyticsEvent('grid_save_image', { 
                    route_id: activeRouteId,
                    day_type: selectedDay,
                    direction: direction 
                });
            }
            
            document.body.removeChild(exportContainer);
        });
    } catch (e) {
        console.error(e);
        stopCreatingToast();
        if (typeof showToast === 'function') showToast("Snapshot failed.", "error");
        if(document.body.contains(exportContainer)) document.body.removeChild(exportContainer);
    }
}

export async function triggerNoticeShare() {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    
    if (window._pendingShareFile && window._pendingShareText) {
        try {
            const data = {
                title: 'Next Train Schedule',
                text: window._pendingShareText,
                files: [window._pendingShareFile]
            };
            if (navigator.canShare && navigator.canShare(data)) {
                await navigator.share(data);
                trackAnalyticsEvent('grid_share_image', { location: 'notice_share' });
            } else {
                if (typeof showToast === 'function') showToast("Sharing files not supported on this browser.", "error");
            }
        } catch (e) {
            if (e.name !== 'AbortError') {
                console.error("Share failed:", e);
                if (typeof showToast === 'function') showToast("Share failed.", "error");
            }
        }
    } else {
        if (typeof showToast === 'function') showToast("No image to share. Please take a new snapshot.", "error");
    }
}

// Global window namespaces
if (typeof window !== 'undefined') {
    window.Renderer = Renderer;
    window.takeGridSnapshot = takeGridSnapshot;
    window.triggerNoticeShare = triggerNoticeShare;
}