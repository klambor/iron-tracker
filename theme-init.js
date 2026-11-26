/* Тема до первой отрисовки, чтобы не было вспышки: по умолчанию светлая.
   Вынесено из index.html отдельным файлом: инлайновый скрипт запрещает строгая CSP. */
try {
  if (localStorage.getItem('iron_tracker_theme') === 'dark') {
    document.documentElement.classList.add('theme-dark');
  }
} catch (e) {}

/* Защита от встраивания в чужой iframe: на GitHub Pages заголовок X-Frame-Options
   поставить нельзя, а frame-ancestors в meta игнорируется. */
if (window.top !== window.self) {
  try { window.top.location = window.self.location; } catch (e) {}
}
