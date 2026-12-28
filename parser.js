// Booking reader, the same rules as the Android app. Dates are day/month.
(function (root) {
const labelled = /^\s*(pick[ -]?up(?: address| location| from| time| date)?|pu|from|drop[ -]?off(?: address| location)?|do|to|destination|dest|name|client name|client|customer name|customer|passenger name|passenger|pax name|flight(?: number| no\.?)?|airline|notes?|status|phone|mobile|mob|ph|contact|date|time|price|fare|cost|quote|amount)\s*(?:[:=]|\s-\s)\s*(.*)$/i;
const phoneRx = /(?<!\d)(?:\+?61[ -]?4|\(?0[23478]\)?)(?:[ -]?\d){8}(?!\d)/g;
const priceRx = /(?:A?\$)\s?(\d+(?:\.\d{1,2})?)/i;
const time12 = /(?<![\d:.])(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?\s?([ap])\.?m\.?(?![a-z])/i;
const time24 = /(?<![\d:.$])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/;
const timeRange = /(?<![\d:.])(\d{1,2}(?:[:.]\d{2})?)\s?(?:[ap]\.?m\.?)?\s?(?:\/|-|–|\bor\b)\s?\d{1,2}(?:[:.]\d{2})?\s?([ap])\.?m\.?/gi;
const numericDate = /(?<![\d/])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?(?![\d/-])/g;
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const wordDate = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?/i;
const weekdayRx = /\b(mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|satur|sun)(day)?\b/i;
const street = /\b\d+[a-z]?(?:\/\d+)?\s+[a-z' ]+?\s(?:street|st|road|rd|avenue|ave|drive|dr|court|ct|place|pl|crescent|cres|parade|pde|terrace|tce|highway|hwy|boulevard|bvd|lane|ln|way|circuit|cct|close|esplanade)\b.*/i;
const landmark = /\b(airport|terminal|station|hospital|hotel|shopping centre|cruise terminal)\b/i;
const fromTo = /\bfrom\s+(.+?)\s+to\s+(.+)/i;
const flightRx = /\b(QF|VA|JQ|TL|NZ|EK|SQ|QR|CX|FJ|PX|MH|TG|EY|UA|AA|DL)\s?(\d{1,4})\b/;
const airlines = {QF:'Qantas',VA:'Virgin Australia',JQ:'Jetstar',TL:'Airnorth',NZ:'Air New Zealand',EK:'Emirates',SQ:'Singapore Airlines',QR:'Qatar Airways',CX:'Cathay Pacific',FJ:'Fiji Airways',PX:'Air Niugini',MH:'Malaysia Airlines',TG:'Thai Airways',EY:'Etihad',UA:'United',AA:'American Airlines',DL:'Delta'};
const collectName = /\b(?:[Cc]ollect|[Pp]ick(?:ing)?[ -]?up|[Pp]ickup for|[Bb]ooking for)\s+(?!(?:[Mm]e|[Uu]s|[Ff]rom|[Aa]t|[Tt]he|[Mm]y)\b)([A-Z][a-z'-]+(?:\s[A-Z][a-z'-]+)?)/;
const unitRx = /\b([A-Z]?\d+[A-Z]?)\s+(?=\d+[a-z]?\s+[A-Za-z' ]+?\s(?:St|Street|Rd|Road|Ave|Avenue|Dr|Drive|Ct|Court|Pl|Place|Tce|Terrace|Pde|Parade|Cres)\b)/;
const luggage = /\b(suitcases?|luggage|bags?|passengers?|pax|child seat|baby seat|pram|wheelchair|surfboard|golf clubs?)\b/i;
const streetWords = {st:'Street',rd:'Road',ave:'Avenue',dr:'Drive',ct:'Court',pl:'Place',cres:'Crescent',pde:'Parade',tce:'Terrace',hwy:'Highway',bvd:'Boulevard',ln:'Lane',cct:'Circuit'};

function keyFor(l) {
  if (l.endsWith('time') && l !== 'time') return 'pickuptime';
  if (l.endsWith('date')) return 'date';
  if (l.startsWith('pick') || l === 'pu' || l === 'from') return 'pickup';
  if (l.startsWith('drop') || l === 'do' || l === 'to' || l.startsWith('dest')) return 'destination';
  if (l.startsWith('client') || l.startsWith('customer') || l.startsWith('passenger') || l === 'name' || l === 'pax name') return 'name';
  if (l.startsWith('flight')) return 'flight';
  if (l === 'airline') return 'airline';
  if (l.startsWith('note')) return 'note';
  if (l === 'status') return 'status';
  if (['phone','mobile','mob','ph','contact'].includes(l)) return 'phone';
  if (l === 'time') return 'time';
  return 'price';
}
const clean = v => v.replace(/\s+(?:(?:(?:at|on|@)\s+(?=\d|today|tonight|tomorrow|mon|tue|wed|thu|fri|sat|sun))|(?=today\b|tonight\b|tomorrow\b)).*$/i, '').trim().replace(/[.,;-]+$/, '');
function tidy(a) {
  if (/^(the )?airport$/i.test(a)) return 'Brisbane Airport';
  const s = a.replace(/[, ]+(?:QLD|Queensland)\b(?:\s+4\d{3})?\s*$/i, '');
  return s.replace(/(?<=[A-Za-z'] )(St|Rd|Ave|Dr|Ct|Pl|Cres|Pde|Tce|Hwy|Bvd|Ln|Cct)\b\.?/i, (m, w) => streetWords[w.toLowerCase()]).trim();
}
function startTime(dateText, timeText, now) {
  let h, m;
  const t12 = time12.exec(timeText);
  if (t12) { h = (+t12[1] % 12) + (t12[3].toLowerCase() === 'p' ? 12 : 0); m = +(t12[2] || 0); }
  else { const t = time24.exec(timeText); if (!t) return null; h = +t[1]; m = +t[2]; }
  const cal = new Date(now); cal.setHours(h, m, 0, 0);
  const numeric = [...dateText.matchAll(numericDate)].find(x => +x[1] >= 1 && +x[1] <= 31 && +x[2] >= 1 && +x[2] <= 12);
  const word = wordDate.exec(dateText), weekday = weekdayRx.exec(dateText), lower = dateText.toLowerCase();
  if (numeric || word) {
    const x = numeric || word, day = +x[1];
    const month = numeric ? +x[2] - 1 : MONTHS.indexOf(x[2].toLowerCase());
    const year = x[3] ? (+x[3] < 100 ? 2000 + +x[3] : +x[3]) : null;
    cal.setDate(1); if (year) cal.setFullYear(year); cal.setMonth(month);
    if (day > new Date(cal.getFullYear(), month + 1, 0).getDate()) return null;
    cal.setDate(day);
    if (!year && cal.getTime() < now - 86400000) cal.setFullYear(cal.getFullYear() + 1);
  } else if (lower.includes('tomorrow')) cal.setDate(cal.getDate() + 1);
  else if (lower.includes('today') || lower.includes('tonight')) {}
  else if (weekday) {
    const target = ['sun','mon','tue','wed','thu','fri','sat'].indexOf(weekday[0].toLowerCase().slice(0, 3));
    let add = (target - cal.getDay() + 7) % 7;
    if (add === 0 && cal.getTime() < now) add = 7;
    cal.setDate(cal.getDate() + add);
  } else if (cal.getTime() < now) cal.setDate(cal.getDate() + 1);
  return cal.getTime();
}
function parse(input, now = Date.now()) {
  const text = input.trim().replace(/^\(/, '').replace(/\)$/, '').replace(timeRange, '$1$2m');
  const labels = {}, free = [];
  const lines = text.split(/\r?\n/).map(l => l.replace(/\*/g, '').trim()).filter(Boolean);
  let pending = null;
  const put = (k, v) => { if (!(k in labels)) labels[k] = v; };
  for (const line of lines) {
    const x = labelled.exec(line);
    if (x) {
      const key = keyFor(x[1].toLowerCase()), value = x[2].trim();
      if (!value) pending = (key === 'pickup' || key === 'destination') ? key : null;
      else { put(key, value); pending = null; }
    } else if (pending) { put(pending, line); pending = null; }
    else free.push(line);
  }
  let pickup = labels.pickup || null, destination = labels.destination || null;
  const sentences = free.flatMap(l => l.split(/(?<=[.!?])\s+/));
  const trip = sentences.filter(s => !flightRx.test(s) && !/flight/i.test(s));
  const whole = free.join(' ');
  const air = '(?:the\\s+)?(?:(?:(?:brisbane|bne|domestic|international)\\s+)*airport\\b|(?:(?:qantas|virgin)\\s+)?(?:domestic|international)(?:\\s+terminal)?\\b)';
  if (!pickup && new RegExp('\\b(?:from|at)\\s+' + air, 'i').test(whole)) pickup = 'Brisbane Airport';
  if (!destination && new RegExp('\\b(?:to|drop(?: me)?(?: off)? at)\\s+' + air, 'i').test(whole)) destination = 'Brisbane Airport';
  if (!pickup || !destination) {
    for (const s of trip) { const x = fromTo.exec(s); if (x) { pickup = pickup || clean(x[1]); destination = destination || clean(x[2]); break; } }
  }
  const streets = sentences.map(s => street.exec(s.replace(phoneRx, ''))).filter(Boolean).map(x => clean(x[0]));
  const places = trip.filter(s => landmark.test(s) && s.split(' ').length <= 6).map(clean);
  const all = [...streets, ...places];
  if (pickup && !destination) destination = all.find(a => a !== pickup) || null;
  else if (destination && !pickup) pickup = all.find(a => a !== destination) || null;
  else if (!pickup) { pickup = all[0] || null; destination = all[1] || null; }
  const dateText = [labels.date, labels.pickuptime, labels.time, lines.map(l => l.replace(street, '')).join('\n')].filter(Boolean).join('\n');
  const timeText = [labels.pickuptime, labels.time, text].filter(Boolean).join('\n');
  const fm = flightRx.exec(labels.flight || text);
  const unit = unitRx.exec(whole);
  const extras = [labels.note, unit ? 'Unit ' + unit[1] : null].filter(Boolean)
    .concat(labels.note ? [] : sentences.filter(s => luggage.test(s)));
  const phone = (labels.phone || text).match(phoneRx);
  const named = collectName.exec(text);
  const price = priceRx.exec(text) || (labels.price ? /(\d+(?:\.\d{1,2})?)/.exec(labels.price) : null);
  return {
    name: labels.name || (named ? named[1] : null),
    phone: phone ? phone[0].trim() : null,
    pickup: pickup ? tidy(pickup) : null,
    destination: destination ? tidy(destination) : null,
    start: startTime(dateText, timeText, now),
    price: price ? +price[1] : null,
    flight: labels.flight || (fm ? fm[1] + fm[2] : null),
    airline: labels.airline || (fm ? airlines[fm[1]] : null),
    note: extras.join('. ') || null
  };
}
root.BookingParser = { parse };
})(typeof window !== 'undefined' ? window : globalThis);
