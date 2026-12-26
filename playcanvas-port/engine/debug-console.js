export function initDebugConsole() {
    const panel = document.getElementById('debug-console');
    const list = document.getElementById('debug-console-list');
    const toggle = document.getElementById('debug-console-toggle');
    const closeBtn = document.getElementById('debug-console-close');
    const clearBtn = document.getElementById('debug-console-clear');
    if (!panel || !list || !toggle || !closeBtn || !clearBtn) return null;

    const limit = 500;
    const gameLog = (level, message, details) => {
        const lvl = (level || 'info').toLowerCase();
        const row = document.createElement('div');
        row.className = `debug-row debug-${lvl}`;
        const time = new Date().toLocaleTimeString('ru-RU', { hour12: false });
        let extra = '';
        if (details !== undefined) {
            try { extra = ` ${typeof details === 'string' ? details : JSON.stringify(details)}`; }
            catch (_) { extra = ' [подробности недоступны]'; }
        }
        const line = `[${time}] [${lvl.toUpperCase()}] ${message}${extra}`;
        row.textContent = line;
        list.appendChild(row);
        while (list.children.length > limit) list.firstElementChild.remove();
        list.scrollTop = list.scrollHeight;
        if (lvl === 'error') console.error(line);
        else if (lvl === 'warn') console.warn(line);
        else console.info(line);
    };
    const gameLogTag = (level, tag, message, details) => gameLog(level, `[${tag}] ${message}`, details);

    window.gameLog = gameLog;
    window.gameLogTag = gameLogTag;

    toggle.addEventListener('click', () => {
        const open = panel.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Закрыть логи' : 'Открыть логи');
        if (open) gameLog('info', 'Консоль открыта', { userAgent: navigator.userAgent, screen: `${innerWidth}x${innerHeight}`, pixelRatio: devicePixelRatio });
    });
    closeBtn.addEventListener('click', () => {
        panel.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Открыть логи');
    });
    clearBtn.addEventListener('click', () => {
        list.replaceChildren();
        gameLog('info', 'Логи очищены');
    });

    const copyBtn = document.createElement('button');
    copyBtn.id = 'debug-console-copy';
    copyBtn.type = 'button';
    copyBtn.textContent = '📋 Скопировать';
    copyBtn.style.cssText = 'padding:4px 10px;border-radius:6px;border:1px solid #3f3f46;background:#18181b;color:#e4e4e7;font:12px Inter,sans-serif;cursor:pointer;margin-right:6px;';
    copyBtn.addEventListener('click', async () => {
        const text = Array.from(list.children).map((el) => el.textContent).join('\n');
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            copyBtn.textContent = '✓ Скопировано';
            setTimeout(() => { copyBtn.textContent = '📋 Скопировать'; }, 1400);
        } catch (_) {
            copyBtn.textContent = 'Ошибка';
            setTimeout(() => { copyBtn.textContent = '📋 Скопировать'; }, 1400);
        }
    });
    clearBtn.parentNode.insertBefore(copyBtn, clearBtn);
    window.addEventListener('error', (event) => gameLog('error', event.message || 'Ошибка скрипта', { file: event.filename, line: event.lineno, column: event.colno, stack: event.error?.stack }));
    window.addEventListener('unhandledrejection', (event) => gameLog('error', 'Необработанная ошибка Promise', { reason: String(event.reason), stack: event.reason?.stack }));
    window.addEventListener('online', () => gameLog('info', 'Сеть подключена'));
    window.addEventListener('offline', () => gameLog('warn', 'Сеть отключена'));
    gameLogTag('info', 'ФАЙЛ', 'debug-console.js загружен и инициализирован', { screen: `${innerWidth}x${innerHeight}`, pixelRatio: devicePixelRatio, touch: navigator.maxTouchPoints > 0 });

    return gameLog;
}
