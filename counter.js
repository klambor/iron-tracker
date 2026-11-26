/* Iron Tracker — анонимный счётчик посещений на GoatCounter.

   Что считаем: заход на страницу (просмотр), уникального посетителя, откуда пришёл,
   страну, браузер и устройство. Без кук, без идентификации человека, без рекламных
   профилей. Наружу уходит один запрос-пиксель на goatcounter.com.

   Чего не считаем:
   - localhost, 127.0.0.1, 192.168.x, 10.x, 172.16–31.x, file:// — это уже внутри
     библиотеки (goatcounter.js), плюс она же глушит ботов;
   - адреса с ?demo — съёмка рекламы, чтобы не портить статистику;
   - браузеры с включённым «Do Not Track».

   Включить счётчик: вписать код сайта из goatcounter.com (это то же, что в адресе
   https://КОД.goatcounter.com). Пока стоит CODE — ничего не грузится вообще.

   Исключить свои заходы: открыть сайт с #toggle-goatcounter в конце адреса
   (повторно — снова включить). Это помнит сам браузер.

   Трогать goatcounter.js не нужно — это чужая библиотека, мы только подключаем. */

(function () {
  'use strict';

  var CODE = 'klambor';

  if (!CODE || CODE === 'CODE') return;
  if (/[?&]demo\b/.test(location.search)) return;
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;

  var s = document.createElement('script');
  s.async = true;
  s.src = 'goatcounter.js';
  s.setAttribute('data-goatcounter', 'https://' + CODE + '.goatcounter.com/count');
  document.head.appendChild(s);
})();
