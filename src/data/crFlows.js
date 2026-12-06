// Process change of CR-019 (mock): AS-IS and TO-BE flows plus step descriptions.
// Also used as the worked example inside the downloadable CR Excel template.
import { arrow, box, data, decision, FLOW_COLORS, label, lane, legend, step, terminator } from '../lib/flow/shapes.js'

const LANE_W = 1200
const LANES_Y = [64, 184, 304, 424]
const LANE_H = 120

function lanes(titles) {
  return titles.flatMap((title, i) => lane(20, LANES_Y[i], LANE_W, LANE_H, title))
}

export const CR019_BEFORE = {
  source: 'CR-019 analysis (Jundi)',
  shapes: [
    label(20, 8, 900, 28, 'AS-IS · Case intake from WhatsApp (today)', 'title'),
    label(20, 36, 900, 20, 'Customers chat to the branch phone; staff re-type each case into the CRM by hand.'),
    ...lanes(['Customer', 'Branch staff', 'CRM (system)', 'Contact center']),
    box(160, 96, 160, 56, 'Send question or complaint', 'Customer · WhatsApp to branch phone'),
    box(380, 216, 160, 56, 'Read chat, screenshot details', 'Branch staff · personal phone'),
    box(600, 336, 160, 56, 'Re-type case into CRM', 'Branch staff · CRM case form', 'screen'),
    data(820, 338, 110, 52, 'Case data'),
    decision(805, 434, 140, 100, 'Details\ncomplete?'),
    box(1010, 456, 160, 56, 'Assign & call customer back', 'Supervisor + agent · phone'),
    terminator(1015, 100, 150, 48, 'Answer by phone call'),
    arrow([[320, 124], [460, 124], [460, 216]]),
    arrow([[540, 244], [680, 244], [680, 336]]),
    arrow([[760, 364], [820, 364]]),
    arrow([[875, 390], [875, 434]]),
    arrow([[945, 484], [1010, 484]]),
    label(948, 462, 60, 18, 'Yes', 'yes'),
    arrow([[805, 484], [460, 484], [460, 272]], { color: FLOW_COLORS.no, dash: 'dash' }),
    label(470, 488, 300, 18, 'No – branch asks the customer again', 'no'),
    arrow([[1090, 456], [1090, 148]]),
    label(380, 276, 200, 18, 'Details lost or mistyped', 'no'),
    label(600, 396, 220, 18, 'Avg. 2 h until the case is in CRM', 'no'),
    label(1010, 516, 200, 18, 'No chat history on the case', 'no'),
    step(147, 83, 1),
    step(367, 203, 2),
    step(587, 323, 3),
    step(820, 440, 4),
    step(997, 443, 5),
    step(1002, 87, 6),
    ...legend(20, 556),
  ],
}

export const CR019_AFTER = {
  source: 'CR-019 analysis (Jundi)',
  shapes: [
    label(20, 8, 900, 28, 'TO-BE · Case intake from WhatsApp (proposed)', 'title'),
    label(20, 36, 900, 20, 'One official WhatsApp number connected to the CRM; cases are created and routed automatically.'),
    ...lanes(['Customer', 'WhatsApp Business API', 'CRM (system)', 'Contact center']),
    box(160, 96, 160, 56, 'Send message to official WhatsApp', 'Customer'),
    box(380, 216, 160, 56, 'Forward message to CRM', 'WhatsApp API · webhook', 'screen'),
    decision(590, 314, 150, 100, 'Phone number\nmatches a\ncustomer?'),
    box(810, 336, 160, 56, 'Link chat & create case', 'CRM · automatic', 'screen'),
    box(810, 216, 160, 56, 'Auto-reply: ask name & account no.', 'CRM via WhatsApp API', 'screen'),
    data(1010, 338, 120, 52, 'Case + chat history'),
    box(600, 456, 160, 56, 'Routing rule master', 'Contact center lead', 'master'),
    box(990, 456, 160, 56, 'Reply from CRM inbox', 'Agent · routed by rule M1', 'screen'),
    terminator(990, 100, 160, 48, 'Reply received in WhatsApp'),
    arrow([[320, 124], [460, 124], [460, 216]]),
    arrow([[460, 272], [460, 364], [590, 364]]),
    arrow([[740, 364], [810, 364]]),
    label(744, 342, 60, 18, 'Yes', 'yes'),
    arrow([[665, 314], [665, 244], [810, 244]]),
    label(672, 248, 130, 30, 'No – new contact', 'no'),
    arrow([[890, 272], [890, 336]]),
    label(896, 290, 110, 30, 'creates lead, then case'),
    arrow([[970, 364], [1010, 364]]),
    arrow([[1070, 390], [1070, 456]]),
    arrow([[760, 484], [990, 484]], { color: FLOW_COLORS.reference, dash: 'dash' }),
    label(770, 488, 210, 30, 'Reference: product + branch → agent group', 'reference'),
    arrow([[1150, 484], [1190, 484], [1190, 124], [1150, 124]]),
    label(810, 396, 200, 18, 'Case in CRM within 1 minute', 'yes'),
    step(147, 83, 1),
    step(367, 203, 2),
    step(600, 306, 3),
    step(797, 323, 4),
    step(797, 203, 5),
    step(977, 443, 6),
    step(977, 87, 7),
    step(587, 443, 'M1', true),
    ...legend(20, 556),
  ],
}

const s = (flow, stepNo, process, system, pic, description, next, change, reference = '') => ({ flow, step: stepNo, process, system, pic, description, next, reference, change, remark: '' })

export const CR019_STEPS = [
  s('before', '1', 'Send question or complaint', 'WhatsApp (branch phone)', 'Customer', 'Customer chats to the branch’s own WhatsApp number; there is no official channel.', '2', 'changed'),
  s('before', '2', 'Read chat, screenshot details', 'Branch phone', 'Branch staff', 'Staff read the chat and screenshot name, account no. and problem, often after branch hours.', '3', 'removed'),
  s('before', '3', 'Re-type case into CRM', 'CRM – case form', 'Branch staff', 'Case is created by hand from the screenshot. Average delay 2 h; account numbers are often mistyped.', '4', 'removed'),
  s('before', '4', 'Details complete?', 'CRM', 'Contact center supervisor', '• Yes → Step 5\n• No → back to Step 2: the branch asks the customer again', '5 / 2', 'removed'),
  s('before', '5', 'Assign & call customer back', 'CRM + phone', 'Supervisor, agent', 'Supervisor assigns from a daily list; the agent calls the customer back.', '6', 'changed'),
  s('before', '6', 'Answer by phone call', 'Phone', 'Customer', 'Customer gets the answer by phone; the chat history is not kept in the CRM.', 'End', 'changed'),
  s('after', 'M1', 'Maintain routing rule master', 'CRM – admin', 'Contact center lead', 'Map product + branch to an agent group. Must be set before go-live.', '–', 'new'),
  s('after', '1', 'Send message to official WhatsApp', 'WhatsApp Business', 'Customer', 'One official number is published for all branches.', '2', 'changed'),
  s('after', '2', 'Forward message to CRM', 'WhatsApp Business API', 'System', 'Each incoming message is sent to the CRM by webhook within seconds.', '3', 'new'),
  s('after', '3', 'Phone number matches a customer?', 'CRM', 'System', 'Match the mobile number against the customer master.\n• Yes → Step 4\n• No → Step 5', '4 / 5', 'new', 'Customer master – mobile no.'),
  s('after', '4', 'Link chat & create case', 'CRM', 'System', 'Case is created automatically, category from keywords; the chat is attached to the case.', '6', 'new'),
  s('after', '5', 'Auto-reply: ask name & account no.', 'CRM via WhatsApp API', 'System', 'New contacts get an auto-reply; their answer creates a lead and then the case (Step 4).', '4', 'new'),
  s('after', '6', 'Reply from CRM inbox', 'CRM – agent inbox', 'Contact center agent', 'Case is routed by rule M1 (product + branch → agent group); the agent replies from the CRM.', '7', 'changed', 'M1 – routing rule'),
  s('after', '7', 'Reply received in WhatsApp', 'WhatsApp Business', 'Customer', 'Reply arrives in the same chat; the full history is kept on the case.', 'End', 'changed'),
]

export const CR019_DETAILS = {
  objective: 'Cut case intake time from about 2 hours to under 1 minute and keep the WhatsApp history on the case.',
  scope: 'Official WhatsApp Business number, CRM webhook, auto case creation, auto-reply for new contacts, routing rule master.',
  outOfScope: 'Outbound WhatsApp campaigns; chatbot answers.',
  systems: 'CRM, WhatsApp Business API',
  goLive: '2027-02-15',
  risks: 'Meta business verification can take 2–3 weeks; branch numbers must be retired.',
}
