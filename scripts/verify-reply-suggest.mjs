/**
 * Suggest-a-reply: no commuter emails in the model payload, halt never
 * becomes composer HTML, and Gauteng phones stay off other regions.
 * Run: node scripts/verify-reply-suggest.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    applyDraftGuard,
    buildGeminiRequest,
    buildSuggestPayload,
    buildSuggestUserText,
    certainGreeting,
    composerHtmlFromResult,
    contactBlockForRegion,
    GAUTENG_OFFICES,
    haltPanelText,
    htmlAttrUrl,
    isThreadFileUrl,
    noticeMediaFiles,
    suggestPublicMediaUrl,
    liaisonRules,
    communityStyleRules,
    draftLockRules,
    dropUnaskedSheetFacts,
    remixIndependence,
    INDEPENDENCE_LINES,
    systemInstructionFor,
    normalizeVoicePrefs,
    knowledgeBase,
    noticeQuotePlain,
    withQuotedNoticeText,
    loadSuggestFile,
    unansweredCommuterMessages,
    suggestDraftMessageId,
    emailOutreachText,
    emailOutreachBody,
    mailtoReplyUrl,
    normalizeSuggestRegion,
    outreachPlainText,
    parseSuggestResult,
    PRASA_SURVEY_URL,
    whatsappReplyUrl,
} from '../src/lib/reply-suggest.js';
import { communityScheduleFact, describeRoute } from '../src/lib/reply-knowledge.js';
import { buildReplyScheduleFact, draftBreaksScheduleFact } from '../src/lib/reply-schedule-fact.js';
import { whatsappMarkupToHtml } from '../src/lib/rich-text.js';
import {
    buildTextAssistRequest,
    parseTextAssistResult,
    sanitizeTextAssist,
    textAssistRules,
    comfortAssistText,
    assistHtmlFromText,
} from '../src/lib/text-assist.js';
import { handleRequest, speechPieces } from '../workers/nexttrain-reply/worker.js';
import { fetchLinkPreview, isPublicPreviewUrl, parseLinkPreviewHtml, previewFromMicrolink } from '../src/lib/link-preview.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

const guide = readFileSync(join(ROOT, 'src/pages/guide.astro'), 'utf8');
for (const office of GAUTENG_OFFICES) {
    for (const phone of office.phones) {
        ok(guide.includes(phone), `guide lists ${office.office} ${phone}`);
        ok(contactBlockForRegion('GP').includes(phone), `Gauteng contact block lists ${phone}`);
    }
}
ok(guide.includes(PRASA_SURVEY_URL), 'guide lists the PRASA survey');
ok(contactBlockForRegion('KZN').includes('031 813 0456'), 'KZN contact block lists the customer service desk');
ok(contactBlockForRegion('KZN').includes('give the desk number first'), 'KZN prefers the desk number over the survey');
ok(!contactBlockForRegion('KZN').includes(PRASA_SURVEY_URL), 'KZN contact block omits the live survey URL');
ok(contactBlockForRegion('KZN').includes('only an extra for complex cases'), 'KZN survey is for complex cases only');
ok(!contactBlockForRegion('KZN').includes('011 013 0306'), 'KZN contact block has no Pretoria number');
ok(liaisonRules('KZN').includes('031 813 0456') || contactBlockForRegion('KZN').includes('031 813 0456'), 'KZN desk number is available to the draft');
ok(liaisonRules('KZN').includes('Do not default to the PRASA Customer Experience Survey'), 'drafts prefer regional numbers over the survey');
ok(guide.includes('031 813 0456'), 'guide lists KZN Customer Service desk');
ok(guide.includes('043 700 2030'), 'guide lists PRASA EC East London');
ok(guide.includes('ntombikayise.katsio@prasa.com'), 'guide lists PRASA EC email');
ok(guide.includes('0800 65 64 63'), 'guide lists WC Transport Information Centre');
ok(guide.includes('021 449 6181'), 'guide lists WC Metrorail desk');
ok(contactBlockForRegion('EC').includes('043 700 2030'), 'EC contact block lists PRASA EC');
ok(contactBlockForRegion('EC').includes('ntombikayise.katsio@prasa.com'), 'EC contact block lists the email');
ok(contactBlockForRegion('EC').includes('PRASA EC'), 'EC contact block names Facebook PRASA EC');
ok(contactBlockForRegion('EC').includes('give the East London desk number first'), 'EC prefers the desk number over the survey');
ok(!contactBlockForRegion('EC').includes('011 013 0306'), 'EC contact block has no Pretoria number');
ok(contactBlockForRegion('WC').includes('0800 65 64 63'), 'WC contact block lists the TIC number');
ok(contactBlockForRegion('WC').includes('021 449 6181'), 'WC contact block lists Metrorail WC');
ok(contactBlockForRegion('WC').includes('021 818 7234'), 'WC contact block has emergency numbers for when needed');
ok(contactBlockForRegion('WC').includes('021 449 4240'), 'WC contact block has station operations for when needed');
ok(contactBlockForRegion('WC').includes('give a desk number first'), 'WC prefers desk numbers over the survey');
ok(!contactBlockForRegion('WC').includes(PRASA_SURVEY_URL), 'WC contact block omits the live survey URL');
ok(!contactBlockForRegion('WC').includes('043 700 2030'), 'WC contact block has no EC number');
ok(!contactBlockForRegion('WC').includes('011 013 0306'), 'WC contact block has no Pretoria number');
ok(liaisonRules('KZN').includes('halt'), 'liaison rules tell the model to halt');
ok(liaisonRules('KZN').includes('Thank you for using Next Train'), 'drafts close with the standard line');
ok(liaisonRules('KZN').includes('two blank lines'), 'greeting leaves two blank lines');
const MORNING = Date.parse('2026-11-27T08:30:00+02:00');
ok(liaisonRules('KZN').includes('Good morning, Enock'), 'a certain first name is a time greeting');
ok(liaisonRules('KZN').includes('Good afternoon, Mr Kazembe'), 'a certain surname keeps the title in the time greeting');
ok(certainGreeting({ emails: ['enockelk@gmail.com'], now: MORNING }) === 'Good morning, Enock', 'enockelk is Good morning, Enock');
ok(certainGreeting({ emails: ['j.kazembe@gmail.com'], now: MORNING }) === 'Good morning, Mr Kazembe', 'an initial plus surname keeps the title');
ok(certainGreeting({ texts: ['My name is Thabo Mokoena'], now: MORNING }) === 'Good morning, Thabo', 'a stated first name is used');
ok(certainGreeting({ texts: ['I am Mr Kazembe'], now: MORNING }) === 'Good morning, Mr Kazembe', 'a stated surname keeps the title');
ok(certainGreeting({ alias: 'Kudzi', now: MORNING }) === 'Good morning, Kudzi', 'a real alias is a certain first name');
ok(certainGreeting({ emails: ['info@nexttrain.co.za'] }) === '', 'a role inbox is not a name');
ok(certainGreeting({ emails: ['qwerty@gmail.com'] }) === '', 'a random inbox is not a name');
ok(certainGreeting({ emails: ['marketing.team@gmail.com'] }) === '', 'two ordinary words are not a name');
ok(certainGreeting({ emails: ['thandeka05nxumalo@gmail.com'], now: MORNING }) === 'Good morning, Thandeka', 'a first name glued to a surname is Good morning, Thandeka');
ok(certainGreeting({ emails: ['enock.kazembe@gmail.com'], now: MORNING }) === 'Good morning, Enock', 'firstname.surname is Good morning, Firstname');
ok(certainGreeting({ emails: ['kazembe.enock@gmail.com'], now: MORNING }) === 'Good morning, Enock', 'surname.firstname still finds the first name');
ok(certainGreeting({ texts: ['I am good thanks'] }) === '', 'I am good is not a name');
ok(certainGreeting({ texts: ['I am waiting for the Sunday train'] }) === '', 'I am waiting is not a name');
ok(certainGreeting({ texts: ['Please write to enockelk@gmail.com'], now: MORNING }) === 'Good morning, Enock', 'an email inside the message can name them');
ok(certainGreeting({ alias: 'Coolguy' }) === '', 'a made-up alias is not a certain name');
ok(certainGreeting({ alias: 'pancakes' }) === '', 'pancakes is not a name');
ok(certainGreeting({ alias: 'Pleasure', now: MORNING }) === 'Good morning, Pleasure', 'Pleasure is greeted by name');
ok(certainGreeting({ alias: 'Karabo', now: MORNING }) === 'Good morning, Karabo', 'Karabo is greeted by name');
ok(certainGreeting({ alias: 'Enock LK', now: MORNING }) === 'Good morning, Enock', 'a first name with initials uses the first name');
ok(certainGreeting({ alias: 'Mr Kazembe', now: MORNING }) === 'Good morning, Mr Kazembe', 'an alias with Mr uses the surname');
const named = buildSuggestPayload([
    { deviceId: 'usr_named', email: 'enockelk@gmail.com', text: 'The Sunday train please', timestamp: 10 },
], { deviceId: 'usr_named', now: MORNING });
ok(named.greeting === 'Good morning, Enock', 'the draft payload carries Good morning, Enock');
ok(!JSON.stringify(named).includes('enockelk@gmail.com'), 'the email address stays out of the draft payload');
ok(liaisonRules('KZN').includes('more than 7 days'), 'a week-old message gets a late-reply line');
ok(liaisonRules('GP').includes('word it freshly'), 'ops issues get a fresh independence line');
ok(liaisonRules('GP').includes('looks after the app'), 'ops issues may use a short independence line');
ok(liaisonRules('GP').includes('unfortunately not able to assist'), 'the draft is told not to refuse in a cold line');
ok(communityStyleRules().includes('Hope you\'re well'), 'community drafts follow the room reply style');
ok(draftLockRules().includes('Stay humble and useful'), 'the locked rules keep the PRASA line kind');
ok(liaisonRules('GP').includes('Do not write "theirs to sort out"'), 'independence stays warm');
ok(INDEPENDENCE_LINES.every((line) => !/theirs to sort|not our problem/i.test(line)), 'canned independence lines stay warm');
ok(!/theirs to sort/i.test(remixIndependence('Next Train is not part of PRASA, so this is theirs to sort out.', 'kzn-delay')), 'a blunt independence line is rewritten');
ok(liaisonRules('GP').includes('Do not write "I want to gently mention"'), 'the draft does not open with a disclaimer');
ok(liaisonRules('GP').includes('Do not stack two versions'), 'independence lines stay to one sentence');
ok(liaisonRules('GP').includes('ADMIN ALERT'), 'a quoted notice is an admin alert');
ok(liaisonRules('GP').includes('Only Next Train can post an alert'), 'only admin posts alerts');
ok(liaisonRules('GP').includes('Only if that alert text has a Poll: line'), 'poll thank-you is only for a real poll');
ok(liaisonRules('GP').includes('A photo, a PDF, a text alert, a call for responses, or a call to action is not a poll'), 'a text alert is not called a poll');
ok(liaisonRules('GP').includes('Do not thank them for sharing'), 'a reply is not treated as the commuter posting the alert');
ok(liaisonRules('GP').includes('their service is good'), 'praise cues skip the PRASA disclaimer');
ok(liaisonRules('GP').includes("Thank you for your message where you're asking about"), 'train questions thank for the message, not for asking alone');
ok(liaisonRules('GP').includes('Do not write "Thanks for asking about'), 'Thanks for asking about is banned');
ok(!liaisonRules('GP').includes('independent unofficial'), 'the system prompt does not hand the model the old disclaimer');
const quoted = buildSuggestPayload([
    {
        deviceId: 'usr_quote',
        text: '[ALERT:poll1|notice|What Commuters Said About the Proposed...]\nThey are right about the student prices.',
        timestamp: 20,
    },
], {
    deviceId: 'usr_quote',
    quotedNotices: {
        poll1: noticeQuotePlain({
            title: 'What Commuters Said About the Proposed PRASA Monthly Ticket Prices',
            message: '<p>Thank you to everyone who voted.</p><p>Student prices and the Sunday schedule were the main concerns.</p>',
            poll: {
                question: 'Are the new PRASA monthly ticket prices fair?',
                optionA: "Yes, it's still cheaper",
                optionB: 'No, service is poor',
                optionC: "I'm undecided",
            },
            pollResults: { A: 694, B: 310, C: 324, total: 1328 },
        }),
    },
});
const quotedAlert = quoted.thread.find((row) => row.role === 'alert');
const quotedReply = quoted.thread.find((row) => row.role === 'reply');
ok(quotedAlert && quotedAlert.from === 'admin' && quotedAlert.text.includes('Student prices and the Sunday schedule'), 'the alert is labeled as admin');
ok(quotedAlert.text.includes('694 votes'), 'the draft receives the poll counts');
ok(quotedReply && quotedReply.from === 'commuter' && quotedReply.text.includes('They are right about the student prices'), 'the commuter line is only their reply');
ok(!quotedReply.text.includes('Student prices and the Sunday schedule'), 'the alert text is not inside the commuter line');
const quotedPrompt = buildSuggestUserText(quoted, '');
ok(quotedPrompt.indexOf('ADMIN ALERT') >= 0 && quotedPrompt.indexOf('ADMIN ALERT') < quotedPrompt.indexOf('COMMUTER. This is their reply'), 'the prompt names the alert before the reply');
const storedQuote = withQuotedNoticeText([{ text: 'Hello', quotedText: 'Full stored advisory' }])[0];
ok(storedQuote.alertPlain.includes('Full stored advisory') && storedQuote.text === 'Hello', 'a stored quote stays separate from the commuter words');
const visit = buildSuggestPayload([{
    deviceId: 'usr_visit',
    text: '[ALERT:visit1|notice|Ministerial Oversight Visit and the new bus fleet]\nThe service is good.',
    timestamp: 50,
    quotedText: 'Ministerial Oversight Visit\nThe new bus fleet is in service.',
}], { deviceId: 'usr_visit' });
const visitAlert = visit.thread.find((row) => row.role === 'alert');
const visitReply = visit.thread.find((row) => row.role === 'reply');
ok(visitAlert && visitAlert.from === 'admin' && visitAlert.text.includes('new bus fleet'), 'the ministerial notice is an admin alert');
ok(visitReply && visitReply.text === 'The service is good.' && !visitReply.text.includes('Ministerial'), 'the service comment is only the commuter reply');
ok(knowledgeBase().includes('Centurion'), 'Centurion is in the knowledge base');
ok(knowledgeBase().includes('pta-pien'), 'route keys are in the knowledge base');
ok(describeRoute('pta-pien').includes('Pienaarspoort'), 'pta-pien is Pretoria to Pienaarspoort');
ok(describeRoute('herc-koed').includes('no Saturday'), 'Hercules to Koedoespoort has no Saturday trains');
ok(describeRoute('ec-berlin').includes('no Saturday'), 'East London to Berlin has no Saturday trains');
ok(communityScheduleFact('pta-pien', 'please add just 1 train on Sunday', null).includes('no Sunday train service'), 'a Sunday ask says this line has no Sunday service');
ok(communityScheduleFact('pta-pien', 'the morning train', null) === '', 'a message that does not name a day adds no sheet fact');
ok(communityStyleRules().includes('say what the sheet shows first'), 'a community draft leads with the timetable fact');
ok(knowledgeBase().includes('first Monday'), 'Cato Ridge maintenance day is in the knowledge base');
ok(knowledgeBase().includes('R215.00'), 'zone 1 monthly fare is in the knowledge base');
ok(knowledgeBase().includes('1 December 2026'), 'monthly fare date is in the knowledge base');
ok(knowledgeBase().includes('09:30'), 'off-peak window is in the knowledge base');
const photoUrl = 'https://firebasestorage.googleapis.com/v0/b/app/o/feedback_attachments%2Fa.jpg?alt=media&token=abc';
const pdfUrl = 'https://firebasestorage.googleapis.com/v0/b/app/o/feedback_attachments%2Fa.pdf?alt=media&token=abc';
ok(isThreadFileUrl(photoUrl), 'a chat photo URL is allowed');
ok(isThreadFileUrl(pdfUrl), 'a chat PDF URL is allowed');
ok(!isThreadFileUrl('https://evil.example/a.jpg'), 'a foreign file URL is dropped');
ok(isThreadFileUrl('https://nexttrain.co.za/images/alerts/fare.jpg'), 'an alert poster can be sent to Co-Pilot');
ok(suggestPublicMediaUrl('/images/alerts/fare.jpg') === 'https://nexttrain.co.za/images/alerts/fare.jpg', 'a catalog poster becomes an absolute address');
const posterFiles = noticeMediaFiles({ imageUrl: '/images/alerts/fare.jpg', message: 'Fares' });
ok(posterFiles.length === 1 && posterFiles[0].kind === 'image', 'a quoted alert poster is a file on the draft');
ok(whatsappMarkupToHtml('*Metrorail Update*') === '<b>Metrorail Update</b>', 'WhatsApp stars become bold');
ok(whatsappMarkupToHtml('hello') === '', 'plain alert paste stays plain text');
const gap = unansweredCommuterMessages([
    { from: 'commuter', text: 'The Sunday train' },
    { from: 'commuter', text: 'Also the monthly ticket' },
]);
ok(gap.length === 2, 'two messages with no admin reply both stay unanswered');
const answered = unansweredCommuterMessages([
    { from: 'commuter', text: 'First' },
    { from: 'admin', text: 'Replied' },
    { from: 'commuter', text: 'Latest' },
]);
ok(answered.length === 1 && answered[0].text === 'Latest', 'an earlier reply is not asked again');
const longThread = Array.from({ length: 45 }, (_, i) => ({
    deviceId: 'usr_long',
    text: `Message ${i}`,
    timestamp: i + 1,
    region: 'GP',
    routeId: 'pta-pien',
}));
const longPayload = buildSuggestPayload(longThread, { deviceId: 'usr_long' });
ok(longPayload.thread.length === 45, 'the whole thread is sent');
ok(longPayload.thread[0].text === 'Message 0', 'the earliest message is kept');
const withFile = buildSuggestPayload([
    { deviceId: 'usr_file', text: 'See this', attachmentUrl: photoUrl, timestamp: 1, region: 'GP', routeId: 'pta-pien' },
    { deviceId: 'usr_file', text: 'And this', attachmentUrls: [pdfUrl], timestamp: 2 },
], { deviceId: 'usr_file' });
ok(withFile.files.length === 2, 'chat photos and PDFs are attached to the draft');
ok(withFile.files.some((file) => file.kind === 'pdf'), 'a PDF is marked as a PDF');
const contextText = buildSuggestUserText({
    thread: [{ from: 'commuter', text: 'Why does it end on the 31st?', at: 1 }],
    draftContext: 'Monthly tickets end on the last day of the calendar month.',
    routeId: 'pta-pien',
}, '');
ok(contextText.includes('last day of the calendar month'), 'operator context is sent with the rerun');
ok(contextText.includes('Pienaarspoort'), 'the open route is named in the prompt');
ok(contextText.includes('Answer every one') || contextText.includes('One message still needs a reply'), 'unanswered messages are called out');
ok(knowledgeBase().includes('Midway'), 'Vereeniging operating stations are in the knowledge base');
ok(!liaisonRules('KZN').includes('011 013 0306'), 'KZN rules do not hand the model a Gauteng number');

const thread = [
    {
        deviceId: 'usr_current',
        text: 'Please email rider@example.com about the Sunday train to kwaNdengezi',
        email: 'rider@example.com',
        region: 'KZN',
        routeId: 'kzn-pinetown',
        timestamp: 100,
        status: 'unread',
    },
    {
        deviceId: 'usr_current',
        isFromAdmin: true,
        text: 'Hey there',
        timestamp: 200,
    },
];
const others = [
    {
        deviceId: 'usr_other',
        text: 'We need a Sunday train for church at kwaNdengezi',
        email: 'other@example.com',
        region: 'KZN',
        routeId: 'kzn-pinetown',
        timestamp: 50,
    },
    {
        deviceId: 'usr_other',
        isFromAdmin: true,
        text: 'I cannot add Sunday trains. Ask PRASA.',
        timestamp: 80,
    },
    {
        deviceId: 'usr_far',
        text: 'Ticket price is too high',
        region: 'GP',
        routeId: 'pta-pien',
        timestamp: 40,
    },
    {
        deviceId: 'usr_far',
        isFromAdmin: true,
        text: 'Fares belong to PRASA.',
        timestamp: 70,
    },
];
const payload = buildSuggestPayload([...thread, ...others], {
    deviceId: 'usr_current',
    alias: 'rider@example.com',
    allItems: [...thread, ...others],
});
const packed = JSON.stringify(payload);
ok(!packed.includes('rider@example.com'), 'payload omits the commuter email');
ok(!packed.includes('other@example.com'), 'similar replies omit the other email');
ok(packed.includes('[email]'), 'email text is redacted');
ok(payload.region === 'KZN', 'thread region is KZN');
ok(payload.similar.length === 1, 'only the similar KZN reply is included');
ok(payload.similar[0].deviceId === 'usr_other', 'similar reply is the other thread');
ok(!packed.includes('usr_far') , 'unrelated Gauteng thread is left out');

const halted = applyDraftGuard({
    action: 'draft',
    reply: 'Please call Pretoria on 011 013 0306.',
}, 'KZN');
ok(halted.action === 'halt', 'a Gauteng number on a KZN draft becomes a halt');
ok(composerHtmlFromResult(halted) === null, 'halt JSON never becomes composer HTML');
ok(haltPanelText(halted).includes('Gauteng'), 'halt text explains the blocked number');

const wcOk = applyDraftGuard({
    action: 'draft',
    reply: 'Please call the Transport Information Centre on 0800 65 64 63.',
}, 'WC');
ok(wcOk.action === 'draft', 'Western Cape may use the TIC number');
const wcOnKzn = applyDraftGuard({
    action: 'draft',
    reply: 'Please call Metrorail on 021 449 6181.',
}, 'KZN');
ok(wcOnKzn.action === 'halt', 'a Western Cape number on a KZN draft becomes a halt');
const kznOnWc = applyDraftGuard({
    action: 'draft',
    reply: 'Please call the KZN desk on 031 813 0456.',
}, 'WC');
ok(kznOnWc.action === 'halt', 'a KZN number on a WC draft becomes a halt');

const scriptDraft = parseSuggestResult({ action: 'draft', reply: '<script>alert(1)</script>' });
const html = composerHtmlFromResult(scriptDraft);
ok(html && !html.includes('<script>'), 'composer HTML escapes a draft');
ok(html.includes('&lt;script&gt;'), 'composer keeps the draft as text');
ok(composerHtmlFromResult(parseSuggestResult('{"action":"halt","reply":"<b>no</b>","questions":["Which route?"]}')) === null, 'a halt string is not composer HTML');

const allowed = applyDraftGuard({ action: 'draft', reply: 'Johannesburg is 011 013 0191.' }, 'GP');
ok(allowed.action === 'draft', 'Gauteng may use a Gauteng office number');
ok(composerHtmlFromResult(allowed)?.includes('011 013 0191'), 'a real draft can fill the composer');

const gemini = buildGeminiRequest({
    payload,
    sharedNote: 'Be warm.',
    images: [{ mimeType: 'image/png', data: 'aaaa' }],
});
ok(!gemini.systemInstruction.parts[0].text.includes(PRASA_SURVEY_URL), 'known-region Gemini request omits the survey URL');
ok(gemini.systemInstruction.parts[0].text.includes('only an extra for complex cases'), 'known-region Gemini still mentions survey as complex-case prose');
ok(contactBlockForRegion('').includes(PRASA_SURVEY_URL), 'unknown region still carries the survey URL');
ok(!JSON.stringify(gemini).includes('rider@example.com'), 'Gemini request has no commuter email');
ok(gemini.contents[0].parts.some((part) => part.inlineData?.mimeType === 'image/png'), 'images ride along as inline data');

const surveyOnly = applyDraftGuard({
    action: 'draft',
    reply: `Please complete the PRASA Customer Experience Survey: ${PRASA_SURVEY_URL}`,
}, 'KZN');
ok(surveyOnly.action === 'draft', 'a survey-only KZN draft is filled with the desk instead of a halt');
ok(surveyOnly.reply.includes('031 813 0456'), 'that KZN draft receives the customer desk number');
const wcHandoff = applyDraftGuard({
    action: 'draft',
    reply: 'Hi there,\n\n\nPlease contact PRASA about the cancelled train.\n\nThank you for using Next Train.',
}, 'WC');
ok(wcHandoff.action === 'draft' && wcHandoff.reply.includes('0800 65 64 63') && wcHandoff.reply.includes('021 449 6181'), 'a Western Cape handoff gets both primary desks');
const independence = applyDraftGuard({
    action: 'draft',
    reply: 'Hi there,\n\n\nSince Next Train is an independent app we developed, we are unfortunately not able to assist with this one.\n\nThank you for using Next Train.',
}, 'EC');
ok(independence.action === 'draft' && !independence.reply.includes('043 700 2030'), 'the independence line alone does not demand a desk number');
ok(!independence.reply.includes('independent app we developed'), 'the stock independence sentence is remixed');
const reopenAt = Date.parse('2026-11-30T14:04:00Z');
const reopened = applyDraftGuard({
    action: 'draft',
    reply: 'Good afternoon, Thabo\n\nGood morning, Thabo.\n\nApologies for the late reply. On the Hercules to Koedoespoort line, Gezina is on the published weekday sheet, but this line has no Saturday trains and no public-holiday trains, and Queenswood is not listed on this route. For service updates, please contact PRASA in Pretoria at 011 013 0306.',
}, 'GP', [{
    from: 'commuter',
    text: 'Morning, it has been a long time since asking about the reopening of stations like queenswood and Gezina.',
}], { surface: 'community', alias: 'Thabo AM', now: reopenAt });
ok(reopened.action === 'draft', 'a reopening draft still posts');
ok(reopened.reply.startsWith('Good afternoon, Thabo'), 'the clock greeting is the only opening');
ok(!/good morning/i.test(reopened.reply), 'their Morning is not copied as a second greeting');
ok((reopened.reply.match(/Good afternoon/g) || []).length === 1, 'the afternoon greeting appears once');
ok(!/saturday|weekday sheet|not listed/i.test(reopened.reply), 'an unasked sheet claim is removed');
ok(reopened.reply.includes('011 013 0306'), 'the Pretoria desk stays');
ok(reopened.reply.includes('Apologies for the late reply.'), 'the late reply stays');
const remixSeen = new Set([
    'Please reopen Queenswood',
    'The train was late at Cape Town station today',
    'The ticket office at Germiston was closed',
    'Can you add a Saturday train',
    'The fare at Naledi was wrong',
    'Staff were not at the gate',
].map((seed) => remixIndependence('Since Next Train is an independent app we developed, we are unfortunately not able to assist with this one.', seed)));
ok(remixSeen.size >= 2, 'different messages do not share one independence line');
ok(!/independent app we developed|not directly linked to PRASA|unfortunately not able/i.test([...remixSeen].join('\n')), 'both stock lines are replaced');
ok(INDEPENDENCE_LINES.every((line) => !/unfortunately|cannot help|no influence|do not work for PRASA/i.test(line)), 'canned independence lines stay kind');
ok(systemInstructionFor({ region: 'GP', surface: 'community', stylePrompt: 'Be silly.' }).includes('Do not write a greeting line'), 'a saved community prompt still gets the greeting lock');
ok(draftLockRules().includes('Do not write a greeting line'), 'the greeting lock is explicit');
ok(communityStyleRules().includes('brief and considerate'), 'community drafts are asked to stay short');
ok(dropUnaskedSheetFacts('This line has no Saturday trains.', [{ text: 'What time is the Saturday train?' }]).includes('Saturday'), 'a Saturday question keeps the Saturday fact');
const asking = applyDraftGuard({
    action: 'draft',
    reply: 'Hi there,\n\n\nThank you for asking about the Sunday train.\n\nThank you for using Next Train.',
}, 'GP');
ok(asking.reply.includes("Thank you for your message where you're asking about the Sunday train."), 'asking-about becomes thank you for your message');
ok(!/thank you for asking about/i.test(asking.reply), 'the short asking-about line is removed');
const pollDraft = applyDraftGuard({
    action: 'draft',
    reply: 'Hi there,\n\n\nThey are right about the student prices.\n\nThank you for using Next Train.',
}, 'GP', quoted.thread);
ok(pollDraft.action === 'draft', 'a poll reply still drafts');
const pollLines = pollDraft.reply.split('\n');
ok(/^Good (morning|afternoon|evening)$/.test(pollLines[0]), 'poll thank-you keeps the time greeting');
ok(pollLines[3] === 'Thank you for replying to our poll.', 'poll thank-you is its own line under the greeting');
const falsePoll = applyDraftGuard({
    action: 'draft',
    reply: 'Hi there,\n\n\nThank you so much for replying to our poll.\n\nThe fares are still reasonable.\n\nThank you for using Next Train.',
}, 'GP', visit.thread);
ok(falsePoll.action === 'draft' && !/poll/i.test(falsePoll.reply), 'a text alert is not thanked as a poll');
ok(falsePoll.reply.includes('The fares are still reasonable.'), 'the rest of that draft stays');
const deskOk = applyDraftGuard({
    action: 'draft',
    reply: 'Please call the Customer Service desk on 031 813 0456 and ask for a reference number.',
}, 'KZN');
ok(deskOk.action === 'draft', 'a KZN desk-number ops draft is allowed');
ok(normalizeSuggestRegion('easterncape') === 'EC', 'easterncape normalizes to EC');
ok(normalizeSuggestRegion('Eastern Cape') === 'EC', 'Eastern Cape normalizes to EC');

const adminJs = readFileSync(join(ROOT, 'public/js/admin.js'), 'utf8');
ok(!adminJs.includes('Sent while signed out'), 'the inbox does not label Sent while signed out');
ok(adminJs.includes('quotedNoticesForSuggest'), 'suggest reply loads the full quoted notice');
ok(adminJs.includes('id="reply-suggest"'), 'reply composer has Suggest reply');
ok(adminJs.includes('id="admin-reply-suggest-context"'), 'a halt can take the missing fact');
ok(adminJs.includes('id="admin-reply-suggest-status"'), 'suggest shows progress while it writes');
ok(adminJs.includes('id="admin-reply-suggest-done"'), 'a finished draft note is shown after Suggest');
ok(adminJs.includes('id="admin-copilot-settings"'), 'Co-Pilot settings is a full-screen sheet');
ok(adminJs.includes('id="admin-reply-guide-modal"'), 'Guide this reply opens a dedicated modal');
ok(adminJs.includes('id="admin-reply-guide-text"') && adminJs.includes('textarea id="admin-reply-guide-text"'), 'Guide this reply uses a multi-line textarea');
ok(adminJs.includes('id="admin-reply-guide-files"'), 'Guide this reply accepts attachments');
ok(adminJs.includes('allowPdf: true'), 'Guide attachments may include PDFs');
ok(adminJs.includes('Admin.fetchStationReviews'), 'Community Monitor loads station reviews');
ok(adminJs.includes('Admin.renderStationReviews'), 'Community Monitor renders station reviews');
ok(adminJs.includes('Admin.setStationReviewStatus'), 'operators can approve or reject station reviews');
ok(adminJs.includes('station_reviews_public'), 'approved reviews mirror to the public path');
ok(adminJs.includes('admin-reply-suggest-once'), 'this-reply-only context has its own field');
ok(adminJs.includes('Save for all future replies'), 'future context save is labelled clearly');
ok(adminJs.includes('copilotContactChipsHtml'), 'Co-Pilot shows contact chips under the header');
ok(adminJs.includes('admin-reply-scroll'), 'Co-Pilot body scrolls so the header can move away');
ok(adminJs.includes('Next Train Composer'), 'the write modal is Next Train Composer');
ok(adminJs.includes('Next Train Co-Pilot'), 'the reply modal is Next Train Co-Pilot');
ok(adminJs.includes('Using the whole field.'), 'Write uses the field without a selection');
ok(!adminJs.includes('Using the selected text.'), 'Write no longer requires a selection');
ok(adminJs.includes('A blank note is not saved.'), 'a blank shared note is refused');
ok(adminJs.includes('shrink-0 rounded-t-lg'), 'the reply formatting bar does not shrink away');
ok(adminJs.includes('whatsappMarkupToHtml'), 'service alerts convert WhatsApp paste marks');
ok(adminJs.includes('Admin.suggestReplyForThread'), 'thread options can suggest a reply');
const suggestStart = adminJs.indexOf('runSuggestReply: async (');
const suggestEnd = adminJs.indexOf('openReplyModal:', suggestStart);
const suggestBody = adminJs.slice(suggestStart, suggestEnd);
ok(suggestStart >= 0 && suggestEnd > suggestStart, 'runSuggestReply body is located for checks');
ok(suggestBody.includes('composerHtmlFromResult'), 'suggest fills the composer from the helper');
const sent = outreachPlainText('Hi there<br><br><span style="color: #9ca3af; font-style: italic;">- Enock</span>');
ok(sent === 'Hi there\n\n- Enock', 'outreach text keeps the same reply and sign-off');
const rich = '<div>Hi there,</div><div>Thanks for sharing your thoughts.</div><br><br><span style="color: #9ca3af; font-style: italic;">- Enock</span>';
ok(outreachPlainText(rich) === 'Hi there,\n\nThanks for sharing your thoughts.\n\n- Enock', 'outreach keeps paragraphs and the sign-off');
ok(emailOutreachText(rich) === 'Hi there,\n\nThanks for sharing your thoughts.', 'email text keeps paragraphs and drops the sign-off');
ok(emailOutreachBody(rich) === 'Hi there,<br><br>Thanks for sharing your thoughts.', 'Zoho email body uses br for the paragraph gaps');
const wa = whatsappReplyUrl('27821234567', sent);
const waText = decodeURIComponent(wa.split('?text=')[1]);
ok(wa.startsWith('https://wa.me/27821234567?text='), 'WhatsApp opens on the number they gave');
ok(waText.startsWith('> Metrorail Next Train | Response\n\n'), 'WhatsApp quote title sits on the first line');
ok(waText.endsWith(sent), 'WhatsApp body is the same reply under the title');
const mail = mailtoReplyUrl('rider@example.com', rich);
ok(mail.startsWith('mailto:rider@example.com?'), 'email opens to their address');
ok(decodeURIComponent(mail.split('subject=')[1].split('&')[0]) === 'Metrorail Next Train | Feedback Response', 'email subject is the feedback response line');
ok(decodeURIComponent(mail.split('body=')[1]) === 'Hi there,<br><br>Thanks for sharing your thoughts.', 'email body keeps paragraphs as br tags and drops the sign-off');
const deletionMail = mailtoReplyUrl('rider@example.com', 'Hello Angelo,\n\nWe received your request to delete your Next Train account.\n\nThank you for trying out Next Train!', 'Next Train | Account Deletion');
ok(decodeURIComponent(deletionMail.split('subject=')[1].split('&')[0]) === 'Next Train | Account Deletion', 'a deletion letter can keep its own subject');
ok(decodeURIComponent(deletionMail.split('body=')[1]) === 'Hello Angelo,<br><br>We received your request to delete your Next Train account.<br><br>Thank you for trying out Next Train!', 'a deletion letter uses br for the Zoho paragraph gaps');
ok(!decodeURIComponent(mail.split('body=')[1]).includes('- Enock'), 'email body has no operator sign-off');
const weekAgo = Date.parse('2026-10-01T00:00:00Z');
const today = Date.parse('2026-10-15T00:00:00Z');
const staleText = buildSuggestUserText({
    thread: [{ from: 'commuter', text: 'Is the sinkhole open yet?', at: weekAgo }],
}, '', today);
ok(staleText.includes('Apologize calmly'), 'a message older than a week asks for a late reply');
const freshText = buildSuggestUserText({
    thread: [{ from: 'commuter', text: 'Is the sinkhole open yet?', at: Date.parse('2026-10-14T00:00:00Z') }],
}, '', today);
ok(freshText.includes('Do not apologize'), 'a recent message does not get a delay apology');
const stripped = parseSuggestResult({
    action: 'draft',
    reply: '[Device: usr_x]\nHi there,\n\n\nThanks for writing.\n\nThank you for using Next Train.',
});
ok(!stripped.reply.includes('[Device:'), 'device id stays out of the reply the operator edits');
ok(stripped.reply.startsWith('Hi there,'), 'the greeting stays in the draft');
ok(!composerHtmlFromResult(stripped).includes('Metrorail Next Train | Response'), 'the in-app draft has no WhatsApp quote title');
ok(htmlAttrUrl(wa).includes('&amp;') === false || wa.includes('&') === false, 'a single-field WhatsApp link needs no extra escape');
ok(htmlAttrUrl(mail).includes('&amp;body='), 'email link escapes the body join for HTML');
ok(whatsappReplyUrl('0821234567', '') === 'https://wa.me/0821234567', 'a number with no reply yet still opens WhatsApp');

ok(suggestBody.includes('/suggest'), 'suggest calls the reply worker');
ok(!suggestBody.includes('inbox/'), 'suggest does not post to inbox');
ok(!suggestBody.includes('resolveFeedback'), 'suggest does not archive the thread');
ok(suggestBody.includes('Draft ready. Edit it, then send.'), 'suggest leaves the draft for editing');
ok(adminJs.includes('message: text'), 'the sent reply is handed to WhatsApp and email');
ok(adminJs.includes("Admin.outreachHref('whatsapp', ph, replyHtml)"), 'the thread WhatsApp chip uses the reply');
ok(adminJs.includes("Admin.outreachHref('email', em, replyHtml)"), 'the thread email chip uses the reply');

const bridge = readFileSync(join(ROOT, 'src/lib/admin-island.js'), 'utf8');
ok(bridge.includes('window.ntReplySuggest'), 'admin bridge exposes the suggest helper');

const worker = readFileSync(join(ROOT, 'workers/nexttrain-reply/worker.js'), 'utf8');
ok(!worker.includes('inbox.json'), 'reply worker does not read the inbox tree');
ok(!worker.includes('feedback.json'), 'reply worker does not read the feedback tree');
ok(worker.includes('gemini-3.5-flash-lite'), 'reply worker uses 3.5 Flash-Lite');
ok(worker.includes('holiday_approvals.json'), 'suggest reads the holiday approval for the day asked');
ok(worker.includes('config/festive.json') && worker.includes('config/route_sheets.json'), 'suggest reads the festive and route-sheet windows');
ok(!worker.includes('full-database.json'), 'suggest does not download the full timetable dump');
ok(!worker.includes('gemini-2.5-flash-lite'), 'reply worker no longer calls 2.5 Flash-Lite');
ok(worker.includes("pathname === '/edit'"), 'write assist has its own route');
ok(worker.includes("pathname === '/speak'"), 'read-aloud has its own operator route');
ok(worker.includes('const SPEAK_MAX = 24000'), 'a long paste is not cut at 900 characters');
ok(worker.includes('export function speechPieces'), 'a long paste is split into Chirp-sized pieces');
ok(worker.includes('READALOUD'), 'saved readings go to the read-aloud bucket');
ok(worker.includes('/speak/archive'), 'saved readings have an operator archive');
ok(worker.includes('en-US-Chirp3-HD-Achernar'), 'read-aloud uses Chirp 3 HD Achernar');
ok(worker.includes("pathname === '/voice'"), 'each operator can save a Chirp voice');
ok(worker.includes('normalizeVoicePrefs'), 'an unknown voice falls back on the worker');
ok(communityStyleRules().includes('Do not end with "Thank you for using Next Train."'), 'community drafts are told not to close with the feedback line');
ok(!communityStyleRules().includes('End every draft'), 'community style does not require the feedback closing');
ok(liaisonRules('GP').includes('Thank you for using Next Train.'), 'feedback drafts still close with the feedback line');
ok(normalizeVoicePrefs({ voice: 'nope', speakingRate: 9, volumeGainDb: 40 }).voice === 'en-US-Chirp3-HD-Achernar', 'an unknown Chirp name stays on Achernar');
ok(normalizeVoicePrefs({ speakingRate: 1.53 }).speakingRate === 1.55, 'speed stays on a Chirp step');
const communityDraft = applyDraftGuard({
    action: 'draft',
    reply: "Thank you for your message where you're asking about Saulsville.\n\nThe desk is 011 013 0306.\n\nThank you for using Next Train.",
}, 'GP', [], { surface: 'community' });
ok(!communityDraft.reply.includes('Thank you for using Next Train.'), 'a community draft drops the feedback closing');
ok(!communityDraft.reply.includes("Thank you for your message where you're asking about"), 'a community draft drops the summary opening');
ok(adminJs.includes('id="admin-prefs-body"'), 'Admin preferences starts as its own System Controls section');
ok(adminJs.includes('id="admin-voice-test"'), 'a voice can be tried before it is saved');
ok(adminJs.includes('bindPremiumSelect'), 'voice choices use the premium menu');
ok(adminJs.includes('admin-prompt-editor'), 'prompts open in a full editor');
ok(adminJs.includes('ntStopOperatorSpeech'), 'read-aloud clears when Developer Mode returns home');
ok(worker.includes('body.preview'), 'a voice test can use the choices on screen');
ok(adminJs.includes('Listen to this draft'), 'Co-Pilot can read the draft aloud');
ok(adminJs.includes('id="admin-reply-speech"'), 'Co-Pilot shows the pause and play tray');
ok(adminJs.indexOf('id="admin-reply-suggest-done"') > adminJs.indexOf('id="reply-send"'), 'the draft-ready line sits under Send');
ok(worker.includes('requireOperator'), 'read-aloud checks the operator token');
ok(worker.includes('SPEAK_HOUR_CHARS'), 'read-aloud has a character cap');
ok(!worker.includes('texttospeech.googleapis.com') || worker.includes('X-Goog-Api-Key'), 'the speech key stays on the worker');
ok(worker.includes('clear'), 'shared note can be cleared online');
ok(worker.includes('readSharedNote'), 'every suggest reloads the saved future note');
const geminiConfig = buildGeminiRequest({
    payload: { thread: [{ from: 'commuter', text: 'Sunday train', at: 1 }], region: 'KZN' },
}).generationConfig;
ok(geminiConfig.thinkingConfig.thinkingLevel === 'MINIMAL', 'drafts ask for minimal thinking');
ok(!('temperature' in geminiConfig), '3.5 requests leave temperature at the model default');
const grammar = buildTextAssistRequest({ text: 'train is late today', action: 'grammar' });
ok(grammar.generationConfig.thinkingConfig.thinkingLevel === 'MINIMAL', 'grammar uses minimal thinking');
ok(textAssistRules('compose').includes('Do not invent'), 'compose cannot invent a fact');
ok(sanitizeTextAssist({ text: 'hi', action: 'nope' }).action === '', 'an unknown writing action is dropped');
let emptyAction = '';
try { buildTextAssistRequest({ text: '', action: 'grammar' }); } catch (err) { emptyAction = err.message; }
ok(emptyAction.includes('text'), 'empty text is refused before Gemini');
ok(parseTextAssistResult('{"text":"The train is late today."}') === 'The train is late today.', 'a writing result is plain text');
const wall = 'Service update: Delays of 40 to 50 minutes due to TFR planned maintenance at Muldersvlei affecting Wellington trains. Single line working is in place between Muldersvlei and Dal Josafat. Train T3503 at 05:20 from Cape Town to Wellington';
const comfort = comfortAssistText(wall);
ok(comfort.startsWith('Service update\n\n'), `a labelled wall gets a title: ${comfort}`);
ok(comfort.includes('\n\nDelays of 40 to 50 minutes'), 'the title is not stuck to the first paragraph');
ok((comfort.match(/\n\n/g) || []).length >= 2, 'the wall is split into paragraphs');
const assistHtml = assistHtmlFromText(comfort);
ok(assistHtml.startsWith('<p><strong>Service update</strong></p>'), 'the title is strong');
ok(assistHtml.includes('<p>Delays of 40 to 50 minutes'), 'the first paragraph stays a paragraph');
ok(!assistHtml.includes('<script'), 'assist html does not pass markup through');
ok(textAssistRules('compose').includes('blank line'), 'compose asks for paragraphs');
ok(adminJs.includes('composer-v3'), 'composer is the full-screen revision');
ok(adminJs.includes('gsmNoticeImageSrc'), 'state monitor resolves poster addresses');
ok(adminJs.includes('comfortAssistText'), 'the composer comforts a wall of text');
ok(adminJs.includes('assistHtmlFromText'), 'the composer paints a title and paragraphs');
ok(adminJs.includes('writeAssistShow'), 'the composer shows the formatted result');
ok(adminJs.includes('openWriteAssist'), 'admin opens the write modal');
ok(adminJs.includes("writeAssistButtonHtml('excl-grid-notice')"), 'exclusions have Write');
ok(adminJs.includes("writeAssistButtonHtml('push-notifications-message')"), 'notifications have Write');
ok(adminJs.includes('sched-override-msg-'), 'holiday popups have Write');
ok(adminJs.includes("fetch(`${Admin.replyWorkerUrl()}/edit`"), 'write calls the reply worker');
const ui = readFileSync(join(ROOT, 'src/lib/ui.js'), 'utf8');
ok(ui.includes("console.error('Toast:'"), 'error toasts are written to the console log');
ok(ui.includes('max-h-40 overflow-y-auto'), 'error toasts can show the whole message');
const blackBox = readFileSync(join(ROOT, 'src/components/BlackBoxCapture.astro'), 'utf8');
ok(blackBox.includes('MAX_ERROR_LINE = 800'), 'error log lines keep the full toast');

const denied = await handleRequest(new Request('https://reply.test/suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
}), {});
ok(denied.status === 401, 'suggest without an operator token is rejected');
const editDenied = await handleRequest(new Request('https://reply.test/edit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Late', action: 'grammar' }),
}), {});
ok(editDenied.status === 401, 'write without an operator token is rejected');
const health = await handleRequest(new Request('https://reply.test/health'), {});
ok(health.status === 200, 'health check stays open');
ok(suggestDraftMessageId([
    { id: 'm1', text: 'first', timestamp: 1 },
    { id: 'm2', text: 'admin', timestamp: 2, isFromAdmin: true },
    { id: 'm3', text: 'latest', timestamp: 3 },
]) === 'm3', 'a draft belongs to the latest unanswered message');
ok(suggestDraftMessageId([
    { id: 'm1', text: 'first', timestamp: 1 },
    { id: 'm2', text: 'admin', timestamp: 2, isFromAdmin: true },
]) === 'm1', 'an answered thread keeps the draft on that commuter message');
const preview = parseLinkPreviewHtml('<html><head><meta property="og:title" content="UCV Survey"><meta property="og:description" content="One minute"><meta property="og:image" content="https://example.com/banner.jpg"></head></html>', 'https://docs.google.com/forms/d/e/abc/viewform');
ok(preview?.title === 'UCV Survey', 'a link preview reads the page title');
ok(preview?.description === 'One minute', 'a link preview reads the page description');
ok(preview?.image === 'https://example.com/banner.jpg', 'a link preview reads the page image');
ok(!isPublicPreviewUrl('http://example.com/a'), 'a preview refuses plain http');
ok(!isPublicPreviewUrl('https://127.0.0.1/secret'), 'a preview refuses a local address');
ok(isPublicPreviewUrl('https://forms.gle/abc'), 'a public https link can be previewed');
const microCard = previewFromMicrolink({
    status: 'success',
    data: {
        title: 'UCV Commuter Survey: PRASA Monthly Ticket Increase',
        description: 'One minute.',
        publisher: 'Google Docs',
        image: { url: 'https://lh4.googleusercontent.com/survey.png' },
        url: 'https://docs.google.com/forms/d/e/abc/viewform?usp=embed_facebook',
    },
}, 'https://forms.gle/8XeSgtyJZFr1tp9cA');
ok(microCard?.title.startsWith('UCV Commuter Survey'), 'a forms link keeps the page title');
ok(microCard?.description === 'One minute.', 'a forms link keeps the page description');
ok(microCard?.image === 'https://lh4.googleusercontent.com/survey.png', 'a forms link keeps the page image');
ok(microCard?.url === 'https://forms.gle/8XeSgtyJZFr1tp9cA', 'the card opens the pasted link');
ok(microCard?.site === 'Google Docs', 'the card names the page site');
const realFetch = globalThis.fetch;
const seen = [];
globalThis.fetch = async (input) => {
    const href = String(input);
    seen.push(href);
    if (href.includes('/unfurl')) {
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
    if (href.includes('api.microlink.io')) {
        return new Response(JSON.stringify({
            status: 'success',
            data: {
                title: 'UCV Commuter Survey',
                description: 'Anonymous and one minute.',
                publisher: 'Google Docs',
                image: { url: 'https://lh4.googleusercontent.com/survey.png' },
            },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('no', { status: 500 });
};
const fallen = await fetchLinkPreview('https://forms.gle/8XeSgtyJZFr1tp9cA', 'https://reply.test');
ok(fallen?.title === 'UCV Commuter Survey' && fallen?.url === 'https://forms.gle/8XeSgtyJZFr1tp9cA', 'a missing unfurl route still builds the link card');
ok(seen.some((href) => href.includes('/unfurl')) && seen.some((href) => href.includes('api.microlink.io')), 'the reply worker is tried before the public page reader');
globalThis.fetch = async (input) => {
    const href = String(input);
    if (href.includes('/unfurl')) {
        return new Response(JSON.stringify({
            url: 'https://example.com/survey',
            title: 'From the worker',
            description: 'Ready',
            image: '',
            site: 'example.com',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('no', { status: 500 });
};
const workerCard = await fetchLinkPreview('https://example.com/other-survey', 'https://reply.test');
ok(workerCard?.title === 'From the worker', 'the reply worker card is stored when the route answers');
globalThis.fetch = realFetch;
const blockedPreview = await handleRequest(new Request('https://reply.test/unfurl?url=' + encodeURIComponent('https://127.0.0.1/x')), {});
ok(blockedPreview.status === 400, 'unfurl refuses a private host');
const draftDenied = await handleRequest(new Request('https://reply.test/draft?id=m1'), {});
ok(draftDenied.status === 401, 'a saved draft stays behind the operator token');
ok(adminJs.includes('persistReplyDraft'), 'closing Co-Pilot keeps the draft');
ok(adminJs.includes('restoreReplyDraft'), 'opening Co-Pilot loads the saved draft');
ok(adminJs.includes('card.style.height = `${height}px`'), 'Co-Pilot fills the screen');
ok(adminJs.includes("suggestBtn.classList.toggle('hidden', halted || guiding)"), 'Suggest reply hides while Co-Pilot is halted or guiding');
ok(adminJs.includes('id="outreach-later-backlog"') && adminJs.includes('id="outreach-later-progress"'), 'Later saves the reply under To do or In progress');
ok(adminJs.includes('outreachMessage'), 'a later ticket keeps the reply for WhatsApp and email');
ok(adminJs.includes('cm-bubble'), 'community monitor paints message bubbles');
ok(adminJs.includes('target.scrollTop = target.scrollHeight'), 'community monitor opens on the latest message');
ok(ui.includes('bindModalBackgroundGuard'), 'a short modal does not scroll the page behind it');

const png = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0]);
const loadedPng = await loadSuggestFile({ url: photoUrl, from: 'commuter' }, async () => new Response(png, { status: 200 }));
ok(loadedPng?.mimeType === 'image/png' && loadedPng.data, 'a chat photo is read from its bytes');
const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34]);
const loadedPdf = await loadSuggestFile({ url: pdfUrl, from: 'commuter' }, async () => new Response(pdfBytes, { status: 200 }));
ok(loadedPdf?.mimeType === 'application/pdf', 'a chat PDF is read from its bytes');
const longPaste = `${'Word. '.repeat(400)}${'Tail. '.repeat(400)}`;
const pieces = speechPieces(longPaste);
ok(pieces.length > 1, 'a paste past one Chirp request is more than one piece');
ok(pieces.every((part) => part.length <= 3000), 'each piece stays inside the Chirp limit');
ok(pieces.join(' ').replace(/\s+/g, ' ').trim() === longPaste.replace(/\s+/g, ' ').trim(), 'splitting a paste does not drop words');
const shortCut = speechPieces('Admin sign-in is a real gate. The browser check opens the login box.');
ok(shortCut.length === 1 && shortCut[0].includes('login box'), 'a short note stays one piece');
ok(readFileSync(join(ROOT, 'src/lib/operator-speech.js'), 'utf8').includes('const SPEAK_MAX = 24000'), 'the phone sends the whole paste');
const { plainSpeech } = await import('../src/lib/operator-speech.js');
const spoken = plainSpeech('**Bottom line:** treat *your* email. `FRUEZC`\n- Do not share');
ok(!spoken.includes('*') && !spoken.includes('`') && spoken.includes('Bottom line') && spoken.includes('your') && spoken.includes('FRUEZC') && spoken.includes('Do not share'), 'read aloud drops asterisks, ticks, and bullet marks');
ok(adminJs.includes('id="alert-speech-dock"') && adminJs.includes('id="alert-speech-tab-archive"'), 'read aloud keeps the controls under the text and has an archive');
ok(adminJs.includes('archive: true'), 'playing from read aloud keeps the audio');

const newYearAskedAt = Date.parse('2026-12-31T21:10:00.000Z');
const newYearFact = buildReplyScheduleFact({
    text: 'Is tomorrow train there',
    routeId: 'germ-leralla',
    region: 'GP',
    askedAt: newYearAskedAt,
    configs: {
        approvals: {
            '2027-01-01': {
                dateKey: '01-01',
                regions: { GP: { status: 'approved', dayType: 'sunday' } },
            },
        },
        festive: null,
        routeSheets: null,
        schedule: null,
    },
});
ok(newYearFact.ok && newYearFact.noService, 'tomorrow after 31 Dec is no service when New Year is approved as Sunday');
ok(newYearFact.text.includes('1 January 2027'), 'the fact names New Year’s Day');
ok(newYearFact.text.includes('Germiston to Leralla has no trains tomorrow'), 'the fact says that line has no trains tomorrow');
ok(!/9 AM|5 PM/i.test(newYearFact.text), 'the fact does not invent festive hours');
const badDraft = 'Yes, trains are running on the festive season schedule from 9 AM to 5 PM.';
ok(!!draftBreaksScheduleFact(badDraft, newYearFact), 'a festive draft is rejected when the fact says no service');
const guarded = applyDraftGuard({ action: 'draft', reply: badDraft }, 'GP', [{ from: 'commuter', text: 'Is tomorrow train there' }], { scheduleFact: newYearFact });
ok(guarded.action === 'halt', 'Suggest reply halts the festive draft for a no-service day');
const goodDraft = applyDraftGuard({
    action: 'draft',
    reply: 'Thank you for your message where you\'re asking about tomorrow.\n\nGermiston to Leralla has no trains tomorrow. It is New Year\'s Day.\n\nThank you for using Next Train.',
}, 'GP', [{ from: 'commuter', text: 'Is tomorrow train there' }], { scheduleFact: newYearFact });
ok(goodDraft.action === 'draft', 'a no-service draft is kept');
ok(knowledgeBase().includes('approved region day wins'), 'the holiday note says an approved day wins');
ok(!knowledgeBase().includes('2026 holidays:'), 'the holiday note is not frozen on 2026');
const factPrompt = buildSuggestUserText({
    thread: [{ from: 'commuter', text: 'Is tomorrow train there', at: newYearAskedAt }],
    routeId: 'germ-leralla',
    region: 'GP',
    scheduleFact: newYearFact.text,
}, '');
ok(factPrompt.includes('Germiston to Leralla has no trains tomorrow'), 'the schedule fact is sent with the draft');

if (failures.length) {
    console.error('verify-reply-suggest FAILED:\n - ' + failures.join('\n - '));
    process.exit(1);
}
console.log('verify-reply-suggest: ok');
