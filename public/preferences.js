/* Apply preferences before the first stylesheet paints. */
(() => {
  const root = document.documentElement;
  const options = {theme: ['system', 'light', 'dark'], density: ['comfortable', 'compact']};
  for (const [key, values] of Object.entries(options)) {
    let saved;
    try { saved = localStorage.getItem('inbox-' + key); } catch { /* Use defaults. */ }
    root.dataset[key] = values.includes(saved) ? saved : values[0];
    document.addEventListener('DOMContentLoaded', () => {
      const control = document.getElementById(key);
      control.value = root.dataset[key];
      control.addEventListener('change', () => {
        root.dataset[key] = control.value;
        try { localStorage.setItem('inbox-' + key, control.value); }
        catch { document.getElementById('announcement').textContent = 'This preference applies to the current page only.'; }
      });
    });
  }
})();
