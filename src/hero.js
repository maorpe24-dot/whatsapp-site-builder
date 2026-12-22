// Homepage hero that converts: a live example of a site being built in WhatsApp (the bot-chat reel)
// right at the top, next to one big WhatsApp button. Replaces the text-only hero and the big photo
// video; the separate "how it works" section is folded into it (same reel, so it is not shown twice).

const WA = 'https://wa.me/972552669264?text=%D7%94%D7%99%D7%99%2C%20%D7%90%D7%A0%D7%99%20%D7%A8%D7%95%D7%A6%D7%94%20%D7%90%D7%AA%D7%A8%20%D7%9C%D7%A2%D7%A1%D7%A7';
const WA_ICON = '<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.2.6 4.4 1.7 6.3L3.2 29l7.3-1.9c1.8 1 3.9 1.5 5.9 1.5 7 0 12.7-5.7 12.7-12.6C29.1 8.6 23 3 16 3zm0 23.1c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4c-1-1.6-1.5-3.5-1.5-5.4 0-5.8 4.8-10.5 10.6-10.5s10.6 4.7 10.6 10.5S21.8 26.1 16 26.1zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.6-1.8-1.7-2.1s0-.5.1-.6l.5-.6c.2-.2.2-.4.3-.6s0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.1-1.2 2.7 1.2 3.1 1.4 3.3 2.4 3.6 5.7 5c.8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5s.3-1.4.2-1.5c-.1-.2-.3-.3-.7-.4z"/></svg>';

const STYLE = `<style id="live-hero-css">
  .hero.live { text-align: right; padding: clamp(22px, 5vw, 70px) 0 0; background: radial-gradient(120% 80% at 100% 0, #eafbf1 0, #fff 60%); }
  .live .lh { display: grid; gap: 18px; grid-template-areas: "top" "demo" "act"; }
  @media (min-width: 860px) { .live .lh { grid-template-columns: 1fr auto; grid-template-areas: "top demo" "act demo"; gap: 0 60px; align-items: end; } .live .lh-act { align-self: start; } }
  .live .lh-top { grid-area: top; } .live .lh-demo { grid-area: demo; } .live .lh-act { grid-area: act; }
  .live .lh-top, .live .lh-act { text-align: center; } @media (min-width: 860px) { .live .lh-top, .live .lh-act { text-align: right; } }
  .live .badge { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 12px; padding: 6px 14px; border-radius: 999px; background: #dcfce7; color: #166534; font-weight: 700; font-size: .95rem; }
  .live .badge i { width: 8px; height: 8px; border-radius: 50%; background: #16a34a; box-shadow: 0 0 0 0 rgba(22,163,74,.6); animation: lhPulse 1.6s infinite; }
  @keyframes lhPulse { to { box-shadow: 0 0 0 10px rgba(22,163,74,0); } }
  .live h1 { font-size: clamp(2.1rem, 7vw, 4.6rem); line-height: 1.05; max-width: 11em; margin: 0 auto .3em; } @media (min-width: 860px) { .live h1 { margin-inline: 0; } }
  .live .sub { font-size: clamp(1.05rem, 2.4vw, 1.4rem); margin: 0 auto 4px; max-width: 24em; } @media (min-width: 860px) { .live .sub { margin: 0 0 26px; } }
  .live .ctas { display: block; margin: 0 0 14px; }
  .btn-wa { display: flex; align-items: center; justify-content: center; gap: 12px; width: 100%; max-width: 460px; margin: 0 auto; min-height: 64px; padding: 12px 22px; border-radius: 18px; background: #13a24a; color: #fff; text-decoration: none; font-weight: 800; font-size: 1.3rem; line-height: 1.2; box-shadow: 0 14px 30px -12px rgba(19,162,74,.7); transition: transform .2s, box-shadow .2s; }
  @media (min-width: 860px) { .btn-wa { margin: 0; } }
  .btn-wa:hover { transform: translateY(-2px); box-shadow: 0 18px 34px -12px rgba(19,162,74,.8); }
  .btn-wa svg { width: 30px; height: 30px; fill: #fff; flex: none; }
  .btn-wa small { display: block; font-weight: 500; font-size: .85rem; opacity: .95; }
  .live .trust { margin: 0 0 18px; color: #424245; font-size: .98rem; display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: center; list-style: none; padding: 0; }
  @media (min-width: 860px) { .live .trust { justify-content: flex-start; } }
  .live .trust li::before { content: "✓ "; color: #16a34a; font-weight: 800; }
  .live .lh-demo { justify-self: center; text-align: center; }
  .live .steps { display: none; }
  @media (max-width: 859px) {
    .live .lh-demo { display: flex; align-items: center; gap: 18px; text-align: right; justify-self: stretch; justify-content: center; }
    .live .steps { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; counter-reset: st; font-size: 1rem; line-height: 1.3; }
    .live .steps li { counter-increment: st; display: flex; gap: 8px; align-items: flex-start; }
    .live .steps li::before { content: counter(st); flex: none; width: 24px; height: 24px; border-radius: 50%; background: #dcfce7; color: #166534; font-weight: 800; font-size: .85rem; display: grid; place-items: center; }
    .live .steps li:last-child { font-weight: 700; }
    .live .demo-cap { display: none; }
  }
  .live .phone { position: relative; width: min(300px, 64vw); aspect-ratio: 9/16; border-radius: 34px; overflow: hidden; background: #0b1220; box-shadow: 0 40px 70px -30px rgba(0,0,0,.55), 0 0 0 8px #fff, 0 0 0 9px rgba(0,0,0,.08); }
  @media (max-width: 859px) { .live .phone { width: min(170px, 44vw); flex: none; border-radius: 24px; box-shadow: 0 24px 40px -20px rgba(0,0,0,.5), 0 0 0 5px #fff, 0 0 0 6px rgba(0,0,0,.08); } .live .phone .tag { top: 6px; left: 6px; font-size: .7rem; } .live .phone .pp { width: 34px; height: 34px; bottom: 8px; left: 8px; } }
  .live .phone video { width: 100%; height: 100%; object-fit: cover; display: block; }
  .live .phone .tag { position: absolute; top: 10px; left: 10px; padding: 4px 10px; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; font-size: .78rem; font-weight: 600; backdrop-filter: blur(6px); }
  .live .phone .pp { bottom: 12px; left: 12px; }
  .live .demo-cap { margin: 14px 0 0; font-weight: 700; } .live .demo-cap a { color: var(--p); text-decoration: none; font-weight: 600; } .live .demo-cap a::after { content: " ‹"; }
  .live .launch { margin: 0 auto 18px; } @media (min-width: 860px) { .live .launch { margin: 18px 0; } }
  @media (max-width: 859px) { .live .launch { margin: 4px auto 14px; } }
  .live .facts { margin-top: clamp(16px, 4vw, 40px); }
</style>`;

const hero = () => `<header class="hero live" id="how">
  <div class="wrap lh">
    <div class="lh-top">
      <p class="badge"><i aria-hidden="true"></i>ככה זה נראה, בשידור חוזר</p>
      <h1>כותבים בוואטסאפ. מקבלים אתר.</h1>
      <p class="sub">אנחנו בונים בשבילכם, ורואים את האתר לפני שמשלמים. עונים לבוט על כמה שאלות, שולחים תמונות, ותוך כמה דקות האתר מוכן.</p>
    </div>
    <div class="lh-demo">
      <div class="phone"><video id="liveDemo" src="/home/img/how-it-works.mp4" poster="/home/img/how-it-works.jpg" muted loop playsinline autoplay preload="auto" aria-label="סרטון: לקוחה בונה אתר לחנות הפרחים שלה בשיחה עם הבוט של SiteUp בוואטסאפ"></video><span class="tag">המחשה</span><button class="pp" id="livePp" type="button" aria-label="עצירת הסרטון">❚❚</button></div>
      <ol class="steps"><li>כותבים "היי" לבוט</li><li>עונים על כמה שאלות</li><li>בוחרים עיצוב ושולחים תמונות</li><li>מקבלים אתר מוכן 🎉</li></ol>
      <p class="demo-cap">מהודעה ראשונה לאתר באוויר · <a href="#gallery">אתרים אמיתיים שבנינו</a></p>
    </div>
    <div class="lh-act">
      <div class="ctas"><a class="btn-wa" href="${WA}" target="_blank" rel="noopener">${WA_ICON}<span>בנו לי אתר בוואטסאפ<small>שולחים "היי" ל-055-2669264</small></span></a></div>
      <ul class="trust"><li>בלי הרשמה ובלי אפליקציה</li><li>הדומיין רשום על שמכם</li><li>עברית, נייד וגוגל</li></ul>
      <!--launch-->
    </div>
  </div>
  $FACTS
</header>
<script>(() => {
  const v = document.getElementById('liveDemo'), b = document.getElementById('livePp');
  if (!v || !b) return;
  const set = () => { const p = v.paused; b.textContent = p ? '▶' : '❚❚'; b.setAttribute('aria-label', p ? 'הפעלת הסרטון' : 'עצירת הסרטון'); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); v.pause(); }
  v.addEventListener('play', set); v.addEventListener('pause', set); set();
  b.addEventListener('click', () => (v.paused ? v.play().catch(() => {}) : v.pause()));
})();</script>`;

/**
 * The homepage with the live-example hero in place of the old one. Takes the facts row (phone,
 * area, hours) from the old hero, drops the old hero's photo video and the separate "how it works"
 * section, and points the nav's "how it works" link at the hero. Safe to call twice.
 */
export function homeWithLiveHero(html) {
  if (html.includes('id="live-hero-css"')) return html;
  const old = html.match(/<header class="hero">[\s\S]*?<\/header>/);
  if (!old) return html;
  const facts = old[0].match(/<div class="facts">[\s\S]*?<\/div>\s*<\/div>/)?.[0] || '';
  return html
    .replace('</head>', `${STYLE}\n</head>`)
    .replace(/<section id="how"[\s\S]*?<\/section>\s*/, '')
    .replace(old[0], () => hero().replace('$FACTS', facts));
}
