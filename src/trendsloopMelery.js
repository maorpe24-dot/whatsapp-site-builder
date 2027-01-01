import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { keepPhoto, listAdded, putAdded, sellPrice } from './trendsloopAdd.js';

/**
 * Trendsloop: the "For Israel" switches and sockets of Melery (melery.com/collections/for-israel), read on 1 Jan 2027.
 * They go into the owner's product page once, held: he looks at the photo, the price and the approval of each one and publishes it there.
 * The supplier's pages show one price per product and not one per choice, so the cost here is that price. Nothing here claims an approval.
 */
const SHOP = 'https://www.melery.com/products/', PICS = 'https://img-va.myshopline.com/image/store/';
const PRO = ['Must be installed by a licensed electrician', 'להתקנה בידי חשמלאי מוסמך בלבד'];
const HUB = ['Needs a Tuya Zigbee hub, sold separately', 'צריך רכזת Zigbee של Tuya, נמכרת בנפרד'];
const MATTER = ['Matter over Wi-Fi, needs a compatible Matter controller', 'עובד ב-Matter דרך WiFi, צריך בקר Matter תואם'];
const COL = ['Color', 'צבע', [['White', 'לבן'], ['Black', 'שחור']]];
const GANG = [['1 button', 'כפתור אחד'], ['2 buttons', '2 כפתורים'], ['3 buttons', '3 כפתורים'], ['4 buttons', '4 כפתורים']];
const MODULES = [
  ['1 switch + socket', 'מפסק אחד ושקע'], ['2 switches + socket', '2 מפסקים ושקע'], ['1 two-way switch', 'מפסק אחד דו-כיווני'], ['2 two-way switches', '2 מפסקים דו-כיווניים'],
  ['3 two-way switches', '3 מפסקים דו-כיווניים'], ['4 two-way switches', '4 מפסקים דו-כיווניים'], ['6 two-way switches', '6 מפסקים דו-כיווניים'],
  ['Socket + dimmer', 'שקע ועמעם'], ['Socket + speed control', 'שקע ווסת מהירות'], ['Socket + TV', 'שקע וחיבור טלוויזיה'], ['Socket + satellite', 'שקע וחיבור לוויין'],
  ['Socket + phone', 'שקע וחיבור טלפון'], ['Socket + CAT5 network', 'שקע ורשת CAT5'], ['Socket + CAT6 network', 'שקע ורשת CAT6'], ['Socket + HDMI', 'שקע ו-HDMI'], ['Socket + blank cover', 'שקע וכיסוי חלק'],
];
// id, page, cost in USD, pictures, English name, Hebrew name, lines, choices, what the owner should check
export const MELERY = [
  ['900000001', 'tuya-wifi-smart-light-switch-israel-wall-socket-plug-electrical-outlet-touch-glass-panel-intelligent-remote-by-alexa-google-home', 19.99,
    ['1687836572360/MeleryFit108.png', '2009421139/1687836572360/S60ea64109600485aa65d0157ed4debc48-24acf4a8-404a-4a9e-8129-cccfc90f1244.jpg'],
    'Wi-Fi Glass Wall Socket with Light Switch', 'שקע קיר WiFi מזכוכית עם מפסק אור',
    [['Israeli socket and light switch in one glass panel', 'שקע ישראלי ומפסק אור בפאנל זכוכית אחד'], ['Works with the Smart Life or Tuya Smart app', 'עובד עם אפליקציית Smart Life או Tuya Smart'], PRO],
    [COL, ['Switches', 'מפסקים', [['1 switch', 'מפסק אחד'], ['2 switches', '2 מפסקים']]]], ''],
  ['900000002', 'melery-israel-wall-socket-wifi-smart-light-switch-tuya-plug-electrical-outlet-touch-glass-panel-intelligent-alexa-google-home', 24.99,
    ['1687836572360/a65be258-bf57-461b-945a-902cb6097247.png', '1687836572360/S6f6a4d520e1142f0b7d2921b704506d6N.webp'],
    'Zigbee Glass Wall Socket with Light Switch', 'שקע קיר Zigbee מזכוכית עם מפסק אור',
    [['Israeli socket up to 16A and light switch up to 10A', 'שקע ישראלי עד 16 אמפר ומפסק אור עד 10 אמפר'], HUB, PRO],
    [COL, ['Switches', 'מפסקים', [['1 switch', 'מפסק אחד'], ['2 switches', '2 מפסקים']]]], 'בדף הספק מוזכרות גם גרסת WiFi וגם גרסת Zigbee. לברר איזו נשלחת.'],
  ['900000003', 'melery-israel-wall-socket-tuya-wifi-smart-power-plug-outlet-usb-type-c-pd-20w-charge-port-for-iphone-by-alexa-dot-google-home', 23.99,
    ['1687836572360/S1a2957428f58451898b5a5b18354c565U.webp', '1687836572360/S3ce87b4cc610417bb5160c78208a866bt.webp'],
    'Wi-Fi Wall Socket, Optional 20W USB-C', 'שקע קיר WiFi, אפשר עם USB-C 20W',
    [['Control from the Tuya Smart app, 2.4 GHz Wi-Fi', 'שליטה מאפליקציית Tuya Smart, רשת WiFi 2.4GHz'], ['USB-C charging up to 20W in the USB model', 'טעינת USB-C עד 20W בדגם עם USB'], PRO],
    [COL, ['Model', 'דגם', [['Without USB', 'בלי USB'], ['With USB', 'עם USB']]]], 'הספק כותב שיש למוצר הזה אישור מכון התקנים (SII), בלי מספר תעודה. לבקש את התעודה.'],
  ['900000004', 'melery-wifi-smart-israel-wall-socket-usb-plug-outlet-type-c-pd-20w-fast-charge-glass-panel-remote-control-by-alexa-google-home', 24.99,
    ['1687836572360/83e74b29-275f-4975-a2ec-5ac83c7f8a75.png', '1687836572360/S0ccdec452deb46bcb12985d1e77fd814C.webp'],
    'Smart Glass Wall Socket with 20W USB-C', 'שקע קיר חכם מזכוכית עם USB-C 20W',
    [['16A socket in a glass panel', 'שקע 16 אמפר בפאנל זכוכית'], ['USB-C charging up to 20W', 'טעינת USB-C עד 20W'], PRO],
    [COL], 'בכותרת של הספק כתוב WiFi, ובמפרט כתוב שצריך רכזת. לברר לפני פרסום.'],
  ['900000005', 'melery-white-tempered-glass-israel-standard-usb-type-c-fast-charging-wall-socket-light-switch-satellite-tv-tel-cat5-cat6', 14.99,
    ['1687836572360/cb64ec0c-a599-465d-9815-0aa8d3f69fbe.png', '1687836572360/S9a025ca69f7b4c73bdb90f6e4931d5f4I.webp'],
    'White Glass Sockets and Switches', 'שקעים ומפסקים מזכוכית לבנה',
    [['White tempered glass panel, 120 x 72 mm', 'פאנל זכוכית מחוסמת לבן, 120 על 72 מ״מ'], ['Regular models, no Wi-Fi', 'דגמים רגילים, בלי WiFi'], PRO],
    [['Model', 'דגם', [...MODULES, ['Socket + 2 USB', 'שקע ו-2 USB'], ['Socket + USB-A and USB-C', 'שקע עם USB-A ו-USB-C'], ['Socket + 20W USB-A and USB-C', 'שקע עם USB-A ו-USB-C, 20W']]]], 'שמות הדגמים תורגמו מקיצורים של הספק. לוודא שהם נכונים, ושהמחיר זהה בכל הדגמים.'],
  ['900000006', 'melery-tuya-wifi-smart-israel-wallswitch-socket-eu-power-plug-outlet-usb-type-c-pd20w-chargeport-for-iphone-alexa-dot-googlehome', 49.99,
    ['1687836572360/Sd3a2a5a9d9b94a9d8eb1180ddd9df10fy.webp', '1687836572360/Sc6bd780247b44de8876d8ea34a1a984bn.webp'],
    'Double Wi-Fi Wall Socket, Optional USB-C', 'שקע קיר WiFi כפול, אפשר עם USB-C',
    [['Two sockets in one glass panel, up to 16A', 'שני שקעים בפאנל זכוכית אחד, עד 16 אמפר'], ['2.4 GHz Wi-Fi, no hub needed', 'רשת WiFi 2.4GHz, בלי רכזת'], PRO],
    [COL, ['Model', 'דגם', [['Without USB', 'בלי USB'], ['1 USB-A and USB-C unit', 'יחידת USB-A ו-USB-C אחת'], ['2 USB-A and USB-C units', '2 יחידות USB-A ו-USB-C']]]], ''],
  ['900000007', 'melery-wifi-tuya-app-israeli-plug-smart-power-strip-type-c-powers-board-remote-control-works-with-google-home-alexa-usb-charging', 39.99,
    ['1687836572360/5cf99e94-164b-4fb4-bb85-7ef3dd422323.png'],
    'Wi-Fi Power Strip with 3 Sockets and USB-C', 'מפצל WiFi עם 3 שקעים ו-USB-C',
    [['3 Israeli sockets, each controlled on its own', '3 שקעים ישראליים, שולטים בכל אחד בנפרד'], ['USB-C charging up to 25W', 'טעינת USB-C עד 25W'], ['2.4 GHz Wi-Fi, Tuya Smart or Smart Life app', 'רשת WiFi 2.4GHz, אפליקציית Tuya Smart או Smart Life']],
    [], 'העומס המרבי לא כתוב בדף הספק. לברר.'],
  ['900000008', 'power-strip-israel-plug-outlets-3-4-5-way-ac-electric-switched-sockets-16a-wire-1.5m-extension-cord-wall-mounted-for-home-office', 18.99,
    ['1687836572360/Sf76fd820e0ac4b74aea7dc173b3f152bz.webp', '1687836572360/Sa5211326efc24c5da825857027a86d87D.webp'],
    'Power Strip with a Switch for Each Socket', 'מפצל עם מתג לכל שקע',
    [['A separate switch for every socket', 'מתג נפרד לכל שקע'], ['Maximum load 2500W', 'עומס מרבי 2500 וואט'], ['For dry indoor use only, no Wi-Fi', 'לשימוש בבית במקום יבש בלבד, בלי WiFi']],
    [['Sockets', 'שקעים', [['4 sockets', '4 שקעים'], ['5 sockets', '5 שקעים']]]], ''],
  ['900000009', 'melery-israel-wifi-tuya-wall-socket-usb-type-c-pd-30w-charge-smart-plug-outlet-glass-panel-remote-control-by-alexa-google-home', 26.99,
    ['1687836572360/189aa8e5-bd51-4478-986f-400afe9ecb97.png', '1687836572360/Sb9427e612666477083ce446e300f7eaeh.webp'],
    'Zigbee Wall Socket with 30W USB-C', 'שקע קיר Zigbee עם USB-C 30W',
    [['Israeli socket up to 16A, USB-C up to 30W', 'שקע ישראלי עד 16 אמפר, USB-C עד 30W'], HUB, PRO], [COL], ''],
  ['900000010', 'melery-tempered-glass-israel-standard-wall-socket-usb-20w-type-c-fast-charging-satellite-tv-tel-cat5-cat6-outlet-light-switch', 15.99,
    ['1687836572360/d0f04652-cd90-4fb1-9666-c497b18d7f3c-(2).png', '1687836572360/Sdf205665c4724774b0eaf5a92269d65eS.webp'],
    'Black Glass Sockets and Switches', 'שקעים ומפסקים מזכוכית שחורה',
    [['Black tempered glass panel, 120 x 72 mm', 'פאנל זכוכית מחוסמת שחור, 120 על 72 מ״מ'], ['Regular models, no Wi-Fi', 'דגמים רגילים, בלי WiFi'], PRO],
    [['Model', 'דגם', [...MODULES, ['Socket + 2 USB-A', 'שקע ו-2 USB-A'], ['Socket + USB-A and USB-C', 'שקע עם USB-A ו-USB-C'], ['Socket + 20W USB-A and USB-C', 'שקע עם USB-A ו-USB-C, 20W'], ['20A switch', 'מפסק 20 אמפר']]]], 'שמות הדגמים תורגמו מקיצורים של הספק. לוודא שהם נכונים, ושהמחיר זהה בכל הדגמים.'],
  ['900000011', 'tuya-israel-power-wall-socket-wifi-smart-life-usb-4-8a-type-c-pd-30w-for-iphone-eu-plug-outlet-glass-panel-by-alexa-google-home', 23.99,
    ['1687836572360/MeleryFit113.png', '2009421139/1687836572360/523d57a4c9c71b6c625260a5daa69b0c.jpg'],
    'White Wi-Fi Wall Socket with 30W USB-C', 'שקע קיר WiFi לבן עם USB-C 30W',
    [['16A socket, USB-C up to 30W', 'שקע 16 אמפר, USB-C עד 30W'], ['2.4 GHz Wi-Fi', 'רשת WiFi 2.4GHz'], PRO], [], ''],
  ['900000012', 'melery-matter-wifi-smart-wall-light-switch-1-2-3-4-gangs-with-neutral-wire-push-physical-light-switches-work-with-homekit-app', 29.99,
    ['1687836572360/392f37eb-b548-4d67-b763-70fa44faf7ab.png', '1687836572360/11ef286d-40b1-4ff9-8a9d-2c5240367c3b.png'],
    'Wi-Fi Push Button Light Switch', 'מפסק אור WiFi עם לחצנים',
    [['Real push buttons, 1 to 4 lights', 'לחצנים אמיתיים, לגוף תאורה אחד עד 4'], MATTER, PRO],
    [COL, ['Buttons', 'כפתורים', GANG]], 'לברר אם הדגם צריך חוט אפס.'],
  ['900000013', 'melery-zigbee-smart-life-light-switch-with-without-neutral-wire-wall-touch-sensor-glass-panel-remote-by-tuya-alexa-google-home-assistant', 19.99,
    ['1687836572360/ts02.png', '1687836572360/580a286d-8f8d-4857-b804-2081017f8bdd.png'],
    'Zigbee Glass Touch Light Switch', 'מפסק אור Zigbee במגע, מזכוכית',
    [['Needs a neutral wire and a wall box at least 35 mm deep', 'צריך חוט אפס וקופסת קיר בעומק 35 מ״מ לפחות'], HUB, PRO],
    [['Color', 'צבע', [...COL[2], ['Gold', 'זהב']]], ['Buttons', 'כפתורים', GANG]], ''],
  ['900000014', 'melery-apple-homekit-smart-things-light-wall-switch-wifi-touch-sensor-remoted-control-by-matter-ewelink-google-home-siri-alexa', 20.99,
    ['1687836572360/28374074-b3f6-4405-8774-abeec7cf303b.png', '1687836572360/Sf76259c89fa44ffb87437811d2fa3582i.webp'],
    'Wi-Fi Glass Touch Light Switch', 'מפסק אור WiFi במגע, מזכוכית',
    [['Works with or without a neutral wire; without one a bypass at the light may be needed', 'עם חוט אפס או בלעדיו. בלי חוט אפס ייתכן שצריך מתאם ליד המנורה'], MATTER, PRO],
    [['Color', 'צבע', [...COL[2], ['Gold', 'זהב']]], ['Buttons', 'כפתורים', GANG]], ''],
].map(([id, page, usd, pics, en, he, lines, groups, check]) => ({ id, page, usd, pics, en, he, lines, groups, check }));

const marker = () => path.join(config.dataDir, 'trendsloop-melery.json');
const readDone = () => { try { return JSON.parse(fs.readFileSync(marker(), 'utf8')); } catch { return []; } };

export function meleryItem(m, names, rate) {
  const combos = m.groups.reduce((all, [, , vs]) => all.flatMap((c) => vs.map(([en]) => [...c, en])), [[]]);
  const price = sellPrice({ amount: m.usd, currency: 'USD' }, rate) / 100;
  return {
    id: m.id, url: SHOP + m.page, supplier: 'Melery', cost: { amount: m.usd, currency: 'USD' }, guessed: 0, at: new Date().toISOString(), status: 'held', kind: 'approval',
    why: `מתחבר לרשת החשמל. לפני פרסום: לוודא שיש אישור תקן ישראלי לדגם הזה, שהתמונה מתאימה, ושהמחיר והמלאי נכונים אצל הספק.${combos.length > 1 ? ' הספק הראה לי מחיר אחד ולא מחיר לכל אפשרות.' : ''}${m.check ? ` ${m.check}` : ''}`,
    p: { h: `il-${m.id}`, t: m.en, c: 'smart', i: names, d: m.lines.map(([en]) => en), o: m.groups.map(([en, , vs]) => [en, vs.map(([v]) => v)]), v: combos.map((c) => [c, price, 0, 1]) },
    he: { t: m.he, d: Object.fromEntries(m.lines), v: Object.fromEntries(m.groups.flatMap(([en, he, vs]) => [[en, he], ...vs])) },
  };
}

/** Puts each product in the owner's page once. One whose photos didn't arrive is tried again at the next start; one he deleted stays deleted. */
export async function addMelery({ rate, get = fetch } = {}) {
  let added = 0;
  for (const m of MELERY) {
    if (readDone().includes(m.id)) continue;
    const names = [];
    for (const [i, pic] of m.pics.entries()) {
      const name = `add-${m.id}-${i + 1}.jpg`;
      try {
        const r = await get(PICS + pic, { signal: AbortSignal.timeout(30_000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        await keepPhoto(name, Buffer.from(await r.arrayBuffer()));
        names.push(name);
      } catch (e) { console.error('trendsloop melery photo', name, e.message); }
    }
    if (!names.length) continue;
    if (!listAdded().some((x) => x.id === m.id)) { putAdded(meleryItem(m, names, rate)); added++; }
    fs.writeFileSync(marker(), JSON.stringify([...readDone(), m.id]));
  }
  if (added) console.log(`trendsloop melery: ${added} products wait for the owner`);
  return added;
}
