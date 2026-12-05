(() => {
  'use strict';
  const meter = document.querySelector('[data-footer-visits]');
  if (!meter) return;
  const api = "https://iezclmijwrtjibgflfqj.supabase.co/rest/v1/rpc/";
  const publicKey = "sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL";
  const sessionKey = "topten-visitor-session";
  const labels = {"en":["Total visitors","Online now"],"ro":["Vizitatori în total","Online acum"],"de":["Besuche insgesamt","Jetzt online"],"it":["Visitatori totali","Online ora"],"fr":["Visiteurs au total","En ligne"],"es":["Visitantes en total","En línea ahora"],"pt":["Total de visitantes","Online agora"],"zh":["访客总数","当前在线"],"ar":["إجمالي الزوار","متصلون الآن"],"ja":["累計訪問者数","現在オンライン"],"ko":["누적 방문자","현재 접속 중"],"ru":["Всего посетителей","Сейчас онлайн"],"ms":["Jumlah pelawat","Dalam talian sekarang"],"hi":["कुल आगंतुक","अभी ऑनलाइन"],"sw":["Jumla ya wageni","Wako mtandaoni"],"vi":["Tổng lượt khách","Đang trực tuyến"],"th":["ผู้เยี่ยมชมทั้งหมด","ออนไลน์ตอนนี้"],"id":["Total pengunjung","Sedang online"],"tr":["Toplam ziyaretçi","Şu an çevrimiçi"],"bn":["মোট দর্শক","এখন অনলাইনে"],"ur":["کل زائرین","ابھی آن لائن"],"bg":["Общо посетители","Онлайн сега"],"cs":["Celkem návštěvníků","Právě online"],"hr":["Ukupno posjetitelja","Trenutačno online"],"da":["Besøgende i alt","Online nu"],"et":["Külastajaid kokku","Praegu võrgus"],"fi":["Kävijöitä yhteensä","Paikalla nyt"],"el":["Σύνολο επισκεπτών","Συνδεδεμένοι τώρα"],"ga":["Cuairteoirí san iomlán","Ar líne anois"],"lv":["Apmeklētāji kopā","Pašlaik tiešsaistē"],"lt":["Iš viso lankytojų","Dabar prisijungę"],"hu":["Összes látogató","Most online"],"mt":["Viżitaturi b’kollox","Online bħalissa"],"nl":["Totaal aantal bezoekers","Nu online"],"pl":["Łącznie odwiedzających","Teraz online"],"sk":["Návštevníci celkovo","Práve online"],"sl":["Skupaj obiskovalcev","Trenutno na spletu"],"sv":["Besökare totalt","Online nu"]};
  const total = meter.querySelector('[data-foot-total]');
  const online = meter.querySelector('[data-foot-online]');
  const totalLabel = meter.querySelector('[data-foot-total-label]');
  const onlineLabel = meter.querySelector('[data-foot-online-label]');
  const request = { headers: { apikey: publicKey }, credentials: 'omit', cache: 'no-store' };
  let timer;
  let pending = false;
  let nextBeat = 0;
  let firstBeat = true;
  let session;
  let language;
  let numbers;

  function localize() {
    const current = (document.documentElement.lang || 'en').toLowerCase().split('-')[0];
    if (language === current) return;
    language = current;
    try { numbers = new Intl.NumberFormat(current); } catch { numbers = new Intl.NumberFormat('en'); }
    const words = labels[current] || labels.en;
    totalLabel.textContent = words[0];
    onlineLabel.textContent = words[1];
  }

  function sessionId() {
    if (session) return session;
    try { session = localStorage.getItem(sessionKey); } catch { /* Storage may be blocked. */ }
    const valid = sessionKey === 'rotabo_sid'
      ? typeof session === 'string' && session.length > 0 && session.length <= 100
      : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session || '');
    if (!valid) {
      session = crypto.randomUUID();
      try { localStorage.setItem(sessionKey, session); } catch { /* This tab keeps the ID. */ }
    }
    return session;
  }

  async function update() {
    if (pending || document.hidden) return;
    localize();
    pending = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      if (sessionKey && Date.now() >= nextBeat) {
        // On first arrival the native visit and first heartbeat can reach the database in either order.
        nextBeat = Date.now() + (firstBeat ? 2000 : 15000);
        firstBeat = false;
        const beat = await fetch(api + 'footer_visit_heartbeat', {
          ...request, method: 'POST', headers: { ...request.headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_session: sessionId() }), signal: controller.signal
        }).catch(() => null);
        if (!beat?.ok) nextBeat = Date.now() + 4000;
      }
      const reply = await fetch(api + 'footer_visit_counts', { ...request, signal: controller.signal });
      if (!reply.ok) return;
      const snapshot = await reply.json();
      if (!Number.isSafeInteger(snapshot.total) || !Number.isSafeInteger(snapshot.online) ||
          snapshot.total < 0 || snapshot.online < 0) return;
      total.textContent = numbers.format(snapshot.total);
      online.textContent = numbers.format(snapshot.online);
    } catch { /* Display the last confirmed numbers while offline. */ }
    finally { clearTimeout(timeout); pending = false; }
  }

  function resume() {
    clearInterval(timer);
    if (document.hidden) return;
    nextBeat = 0;
    update();
    timer = setInterval(update, 2000);
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pagehide', () => clearInterval(timer));
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); });
  resume();
})();
