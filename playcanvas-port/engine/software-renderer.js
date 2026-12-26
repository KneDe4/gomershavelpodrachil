/**
 * Резервный заглушечный обработчик без WebGL для PlayCanvas-порта.
 * Показывает понятное уведомление, если браузер не поддерживает WebGL/WebGL2.
 */
export function createSoftwareFallbackBanner(message = 'WebGL недоступен в этом браузере. Включите аппаратное ускорение.') {
    const existing = document.getElementById('no-webgl-banner');
    if (existing) return existing;
    const div = document.createElement('div');
    div.id = 'no-webgl-banner';
    div.style.cssText = 'position:fixed;inset:16px;z-index:200;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.94);color:#f8fafc;border:1px solid #475569;border-radius:12px;padding:24px;text-align:center;font-family:Inter,sans-serif;';
    div.innerHTML = `<div><div style="font-size:18px;font-weight:800;margin-bottom:8px;">PlayCanvas WebGL недоступен</div><div style="font-size:13px;color:#cbd5e1;">${message}</div></div>`;
    document.body.appendChild(div);
    return div;
}
