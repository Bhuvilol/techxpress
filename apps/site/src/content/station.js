// ALL words on the TechXpress station live here, so they can be edited in
// one place. The scene and the panels read from this file.
//
// ⚠ CONFIRM marks facts the organisers still have to confirm before launch.

export const EVENT = {
  // ⚠ CONFIRM: start of day 1 (check-in), India time. Drives the countdown.
  startsAt: '2026-12-04T09:30:00+05:30',
  // ⚠ CONFIRM: the day registration opens (matches Admin → Rules being switched on).
  registrationOpensOn: '2026-11-27',
  // ⚠ CONFIRM: registration closing day (from the draft timeline).
  registrationClosesOn: '2026-11-29',
  // Exact closing moment (Sun 29 Nov 2026, 11:59 pm IST). Keep in step with LED.countdownTo.
  registrationClosesAt: '2026-11-29T23:59:59+05:30',
  trainNo: '12026',
  trainName: 'TECHXPRESS',
  contactEmail: 'team@soatechxpress.in',
};

export const STATION = {
  english: 'TECHXPRESS JN.',
  hindi: 'टेकएक्सप्रेस जं.', // ⚠ CONFIRM with a native Hindi speaker
  altitude: 'समुद्र तल से ऊँचाई 2026 मी. · HEIGHT ABOVE SEA LEVEL 2026 m',
  platform: { english: 'PLATFORM 1', hindi: 'प्लेटफ़ॉर्म 1' },
};

// The orange LED indicator board.
export const LED = {
  intro: '12026 TECHXPRESS · BOARDING',
  headline: 'THE HACK STARTS NOW!!!',
  // The headline as the station board sets it: one line per row.
  headlineLines: ['THE HACK', 'STARTS NOW!!!'],
  // After the opening the board scrambles again and switches to a countdown
  // to this moment (India time): timer on top, `countdownLabel` below.
  // Once it passes, `closedLabel` shows under the headline.
  countdownTo: '2026-11-29T23:59:59+05:30',
  countdownLabel: 'REGISTRATION CLOSES ON 29 NOV',
  closedLabel: 'REGISTRATION CLOSED · PLATFORM 1',
  status: {
    beforeOpen: 'REGISTRATION CLOSES ON 29 NOV · PLATFORM 1',
    open: 'BOARDING NOW · BOOK YOUR TICKET · PLATFORM 1',
    closed: 'BOOKING CLOSED · DEPARTS 04 DEC',
    departed: 'DEPARTED · HACKATHON IN PROGRESS',
  },
  countdownPrefix: 'DEPARTS IN',
};

// Labels on objects, the menu and hover tags. Hindi ⚠ CONFIRM.
export const LABELS = {
  about: { english: 'About', hindi: 'परिचय', hint: 'About TechXpress' },
  timetable: { english: 'Timetable', hindi: 'समय सारणी', hint: 'Event schedule' },
  prizes: { english: 'Fare chart', hindi: 'किराया सूची', hint: 'Prizes' },
  vote: { english: 'Voting poll', hindi: 'मतदान', hint: 'Vote for your favourite team' },
  faq: { english: 'Enquiry', hindi: 'पूछताछ', hint: 'Questions and answers' },
  pnr: { english: 'PNR status', hindi: 'पी.एन.आर. स्थिति', hint: 'Check your registration' },
  countdown: { english: 'Departure board', hindi: 'प्रस्थान', hint: 'Countdown to the hackathon' },
  book: { english: 'Register here', hindi: 'यहाँ रजिस्टर करें', hint: 'Register for TechXpress' },
  login: { english: 'Login here', hindi: 'यहाँ लॉगिन करें', hint: 'Log in to VORTEX' },
  guide: { english: 'Station guide', hindi: 'स्टेशन गाइड' },
};

export const HINTS = {
  tap: 'Tap anything on the platform',
  tilt: 'Tilt your phone to look around',
  skip: 'Skip',
  motionOff: 'Motion off',
  motionOn: 'Motion on',
};

export const ABOUT = {
  title: 'SOA TechXpress',
  subtitle: "Siksha 'O' Anusandhan · Intra-university hackathon · Bhubaneswar",
  // Word for word from soatechxpress.in/about.
  paragraphs: [
    "SOA TechXpress is an intra-university hackathon designed to bring together innovative minds, aspiring developers, problem-solvers and technology enthusiasts from eight different domains/campuses of Siksha 'O' Anusandhan.",
    'The event aims to establish a collaborative ecosystem where students can identify real-world challenges, exchange ideas, develop innovative solutions and transform concepts into working prototypes.',
    'By bringing together diverse academic backgrounds and technical expertise, TechXpress seeks to encourage interdisciplinary collaboration, creativity, technical excellence and practical problem-solving.',
    'More than just a competition, TechXpress is a platform to learn, connect, innovate and build solutions that can make a difference.',
  ],
  whyTitle: 'Our vision & objectives',
  whyLead: 'Through SOA TechXpress, we aim to:',
  why: [
    'Encourage innovation, creativity and entrepreneurial thinking among students.',
    'Promote interdisciplinary collaboration across all eight participating domains/campuses.',
    'Provide students with an opportunity to work on real-world challenges.',
    'Bridge the gap between theoretical knowledge and practical implementation.',
    'Encourage teamwork, leadership and technical problem-solving.',
    'Create opportunities for interaction between students, faculty members and industry professionals.',
    'Build a culture of innovation and technology-driven development within the SOA community.',
  ],
  perks: 'Win prizes, incubation and mentoring support, and a feature on the SOA website.',
  whoTitle: 'Who can travel',
  // Team rule (confirmed 27 Nov): exactly 5 members, at least one female member.
  // All-ITER teams also need at least one member from a different branch (rules.service.js).
  who: 'Any registered SOA student. Teams of exactly 5 members, with at least one female member in every team. If every member is from ITER, at least one must be from a different branch.',
};

// Event timetable. Times are local and use the 24-hour clock.
export const TIMETABLE = {
  preDeparture: [
    { date: '20 NOV', title: 'Registrations open', detail: 'Release of registration posters, candidate onboarding and team formation' },
    { date: '23 NOV', title: 'Public announcement', detail: 'Banner drop' },
    { date: '24–30 NOV', title: 'Registrations, screening and campaigning' },
    { date: '01 DEC', title: 'Registrations close', key: true },
    { date: '02 DEC', title: 'Final shortlist announcement', detail: 'Venue arrangements and preparations', key: true },
  ],
  days: [
    {
      id: 'day1',
      title: 'Day 1 · Friday 04 Dec · SOA TechXpress',
      stops: [
        { time: '08:30', title: 'Registrations', venue: 'CL' },
        { time: '09:00', title: 'Breakfast', venue: 'CL' },
        { time: '09:45', title: 'Inauguration (online mode)', venue: 'CL' },
        { time: '09:45', title: 'TechXpress hackathon begins', venue: 'CL', key: true },
        { time: '11:00', title: 'Evaluation Wave 1 (Framing)', venue: 'CL 3rd floor' },
        { time: '12:30', title: 'Flashmob (Danza/Odanza)', venue: 'CL 3rd floor' },
        { time: '13:00', title: 'Lunch', venue: 'CL' },
        { time: '15:30', title: 'Evaluation Wave 2 (Integration Checks)', detail: 'Elimination 1 (Top 20)', venue: 'CL 3rd floor', key: true },
        { time: '18:45', title: 'Hackathon break', venue: 'CL' },
        { time: '18:45', title: 'Evening snacks (during the break)', venue: 'CL' },
        { time: '20:45', title: 'Hackathon resumes (online mode)', venue: 'Remote', key: true },
      ],
    },
    {
      id: 'day2',
      title: 'Day 2 · Saturday 05 Dec · SOA TechXpress',
      stops: [
        { time: '08:45', title: 'Arrival of students (Top 20)', detail: 'Breakfast', venue: 'CL 3rd floor' },
        { time: '09:45', title: 'Evaluation Last Wave', detail: 'Elimination for Top 10', venue: 'CL 3rd floor', key: true },
        { time: '13:00', title: 'Lunch', venue: 'CL' },
        { time: '14:00', title: 'Reporting at BGA', venue: 'BGA A' },
        { time: '14:30', title: 'Lighting of the lamp, National Anthem and SOA Anthem', detail: 'Screening of the students’ 24-hour journey, followed by an address by the Pro-VC and guests', venue: 'BGA A' },
        { time: '15:00', title: 'Announcement of Top 10', venue: 'BGA A', key: true },
        { time: '15:15', title: 'Final jury evaluation', venue: 'BGA A', key: true },
        { time: '17:30', title: 'Panel Discussion I', venue: 'BGA A' },
        { time: '18:15', title: 'High tea & evening snacks', venue: 'BGA A' },
      ],
    },
    {
      id: 'day3',
      title: 'Day 3 · Sunday 06 Dec · Abinya 3.1',
      stops: [
        { time: '08:30', title: 'Breakfast', venue: 'CL' },
        { time: '09:00', title: 'Registrations', venue: 'CL 3rd floor' },
        { time: '09:30', title: 'Abinya 3.1 inauguration', detail: 'Ribbon cutting', venue: 'CL' },
        { time: '10:00', title: 'Project exhibition', venue: 'CL 3rd floor', key: true },
        { time: '13:00', title: 'Lunch', venue: 'CL / Glass House TP Cell' },
        { time: '14:00', title: 'Reporting at BGA', venue: 'BGA A' },
        { time: '14:30', title: 'Welcome by Odanza', venue: 'BGA A' },
        { time: '14:45', title: 'Panel Discussion II', venue: 'BGA A' },
        { time: '15:30', title: 'Felicitation ceremony for SOA TechXpress and Abinya 3.1', venue: 'BGA A', key: true },
        {
          time: '17:00', title: 'Cultural Night', venue: 'BGA A', key: true,
          acts: [
            { time: '17:00–17:30', name: 'Danza' },
            { time: '17:30–18:30', name: 'SMC' },
          ],
        },
      ],
    },
  ],
};

// Prizes, written as a railway fare chart. Total ₹65,000.
export const FARES = {
  total: '₹65,000',
  rows: [
    { cls: '1A', className: 'First AC', title: 'Winner', fare: '₹25,000', extra: 'Trophy and medals for every member' },
    { cls: '2A', className: 'Second AC', title: '1st runner-up', fare: '₹15,000', extra: 'Trophy and medals for every member' },
    { cls: '3A', className: 'Third AC', title: '2nd runner-up', fare: '₹10,000', extra: 'Trophy and medals for every member' },
    { cls: 'TQ', className: 'Tatkal Special × 3', title: 'Special awards', fare: '₹5,000 each', extra: 'For the best theme-based ideas' },
  ],
  // ⚠ CONFIRM: whether incubation and the website feature are for the top 3 only.
  perks: 'Top teams also get merit certificates, incubation and mentoring support, and a feature on the SOA website.',
  general: { cls: 'GN', className: 'General', title: 'Every passenger', extra: 'Participation certificate and goodies' },
};

export const FAQ = [
  { q: 'Who can register?', a: 'Any SOA student. Register on this site with your college ID card.' },
  { q: 'Is there a fee?', a: 'No, registration is free.' }, // ⚠ CONFIRM
  { q: 'How big is a team?', a: '5 members per team (mandatory), with at least one female member. If all five are from ITER, at least one must be from a different branch.' },
  { q: 'Can I register without a team?', a: 'Register individually first, then join a team in the VORTEX portal.' },
  { q: 'What happens after I register?', a: 'Your college coordinator checks your details and ID card. Once you are approved, your login code arrives by email from team@soatechxpress.in.' },
  { q: "I haven't received my email.", a: 'Check your spam folder, then check your PNR status here. If it says CONFIRMED but no email arrived, write to the organisers.' },
  { q: 'Where is the hackathon?', a: 'ITER campus, SOA, Bhubaneswar: BGA A and the CL 3rd floor.' }, // ⚠ CONFIRM
  { q: 'What should I bring?', a: 'Your laptop, charger and college ID card.' }, // ⚠ CONFIRM
  { q: 'Will food be provided?', a: 'Yes, meals are provided during the event. See the timetable.' }, // ⚠ CONFIRM
  {
    q: 'Who do I contact?',
    a: 'Call or message either number (WhatsApp or SMS preferred):\n+91 98618 82015  |  +91 94305 61857\nOr write to team@soatechxpress.in.',
  },
];

export const PNR = {
  title: 'PNR enquiry',
  intro: 'Enter the registration number and email you registered with.',
  fields: { registrationNo: 'Registration number', email: 'Email' },
  submit: 'Check PNR',
  checking: 'Checking…',
  soon: 'PNR enquiry opens soon.',
  stamps: {
    CONFIRMED: { label: 'CONFIRMED', text: 'You are verified. Your login code was emailed to you. Download your e-ticket below.' },
    WAITLISTED: { label: 'WAITLISTED', text: 'Your registration is waiting for your coordinator to verify it.' },
    NOT_CONFIRMED: { label: 'NOT CONFIRMED', text: 'Your registration was not approved. Contact the organisers if you think this is a mistake.' },
    CANCELLED: { label: 'CANCELLED', text: 'Your access was cancelled by the organisers.' },
    NO_RESERVATION: { label: 'NO RESERVATION', text: 'No reservation found for these details. Check them, or book your ticket.' },
  },
  download: 'Download e-ticket',
  share: 'Share',
  ticketFooter: 'Souvenir ticket · soatechxpress.in',
};

export const BOOK = {
  title: 'Reservation counter',
  formTitle: 'Reservation requisition form',
  closedBefore: 'Booking opens 27 Nov', // ⚠ CONFIRM
  closedAfter: 'Booking closed',
  successTitle: 'Reservation slip',
  checkPnr: 'Check PNR status',
  login: 'Log in to VORTEX',
};

// ── Added for the station UI (src/ui/). ⚠ CONFIRM the wording. ────────────

// The souvenir e-ticket drawn by src/lib/eticket.js.
export const TICKET = {
  header: 'TECHXPRESS JN. · ELECTRONIC RESERVATION SLIP',
  headerHindi: 'इलेक्ट्रॉनिक आरक्षण पर्ची', // ⚠ CONFIRM with a native Hindi speaker
  kind: 'E-TICKET · SOUVENIR',
  from: 'SOA',
  to: 'TECHXPRESS JN.',
  departure: '09:30 IST', // ⚠ CONFIRM: matches EVENT.startsAt
  stampTop: 'TECHXPRESS JN.',
  stampBottom: 'BOARDING CONFIRMED',
  labels: {
    train: 'Train No. / Name',
    pnr: 'PNR',
    from: 'From',
    to: 'To',
    date: 'Date of journey',
    departure: 'Departure',
    passenger: 'Passenger name',
    institution: 'Institution',
    cls: 'Class',
    coach: 'Coach',
    berth: 'Berth',
    berthType: 'Berth type',
  },
  footerSmall: 'SOA TechXpress · Bhubaneswar · 04 Dec 2026',
  shareTitle: 'My TechXpress ticket',
  shareText: 'Boarding the 12026 TechXpress. See you at TechXpress Jn.!',
};

// Small UI words that were not in the sections above.
export const UI = {
  close: 'Close',
  panelsHeading: 'On the platform',
  closeAnyway: 'Close form',
  keepEditing: 'Keep editing',
  discardQuestion: 'Close the form? What you typed stays here until you leave the page.',
  loadingCounter: 'Opening the counter…',
  liveStatusPrefix: 'Departure board:',
  timetableCols: { time: 'Time', event: 'Event', venue: 'Venue' },
  preDepartureTitle: 'Before departure',
  fareCols: { cls: 'Class', title: 'Passenger', fare: 'Fare', extra: 'Includes' },
  fareTotal: 'Total prize pool',
  fareTitle: 'Fare chart',
  enquiryPlate: { hindi: 'पूछताछ', english: 'ENQUIRY' },
  enquiryTitle: 'Questions and answers',
  bookShutterNote: 'Meanwhile, check the timetable or ask at the enquiry counter.',
  pnrAgain: 'Check another PNR',
  pnrRequired: {
    registrationNo: 'Enter your registration number.',
    email: 'Enter the email you registered with.',
  },
  pnrBadEmail: 'That does not look like a valid email.',
  passengerRef: 'Passenger ref',
  regdNo: 'Regd. number',
};
