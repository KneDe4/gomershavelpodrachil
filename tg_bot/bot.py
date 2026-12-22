import asyncio
import json
import logging
import os
import subprocess
from pathlib import Path
from typing import Any

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

BASE_DIR = Path(__file__).resolve().parent
STATE_FILE = BASE_DIR / "state.json"
ENV_FILE = BASE_DIR / ".env"

logging.basicConfig(
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger("agy-tg-bot")


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_dotenv(ENV_FILE)

BOT_TOKEN = os.environ.get("BOT_TOKEN", "").strip()
AGY_BIN = os.environ.get("AGY_BIN", "agy").strip() or "agy"
PROJECTS_ROOT = Path(os.environ.get("PROJECTS_ROOT", str(BASE_DIR.parent.parent))).resolve()
ALLOWED_USER_IDS = {
    int(x.strip())
    for x in os.environ.get("ALLOWED_USER_IDS", "").split(",")
    if x.strip().isdigit()
}


def load_state() -> dict[str, Any]:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            logger.exception("Не удалось прочитать state.json")
    return {
        "projects": {BASE_DIR.parent.name: str(BASE_DIR.parent)},
        "chats": [],  # [{id, title, project, model}]
        "users": {},  # str(uid) -> {active_chat_id, active_project, model, awaiting_new_chat_project}
    }


def save_state(state: dict[str, Any]) -> None:
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


STATE = load_state()


def user_allowed(user_id: int | None) -> bool:
    if not ALLOWED_USER_IDS:
        return True
    return user_id is not None and user_id in ALLOWED_USER_IDS


def get_user_ctx(user_id: int) -> dict[str, Any]:
    u = STATE.setdefault("users", {}).setdefault(
        str(user_id),
        {
            "active_chat_id": None,
            "active_project": next(iter(STATE.get("projects", {})), None),
            "model": "gemini-helium-medium",
            "mode": "accept-edits",
            "awaiting_new_chat_project": None,
        },
    )
    return u


def discover_projects() -> dict[str, str]:
    projects = dict(STATE.get("projects", {}))
    if PROJECTS_ROOT.exists() and PROJECTS_ROOT.is_dir():
        try:
            for item in sorted(PROJECTS_ROOT.iterdir()):
                if item.is_dir() and not item.name.startswith((".", "$")):
                    if (item / ".git").exists() or (item / "package.json").exists() or (item / "pyproject.toml").exists():
                        projects.setdefault(item.name, str(item))
        except OSError:
            pass
    STATE["projects"] = projects
    save_state(STATE)
    return projects


def fetch_models() -> list[tuple[str, str]]:
    try:
        res = subprocess.run(
            [AGY_BIN, "models"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
        )
        models: list[tuple[str, str]] = []
        for line in res.stdout.splitlines():
            line = line.strip()
            if "\t" in line:
                mid, label = line.split("\t", 1)
                models.append((mid.strip(), label.strip()))
        if models:
            return models
    except Exception:
        logger.exception("Не удалось получить список моделей через agy models")
    return [
        ("gemini-helium-medium", "Gemini Helium (Medium)"),
        ("gemini-helium-low", "Gemini Helium (Low)"),
        ("gemini-helium-high", "Gemini Helium (High)"),
        ("claude-sonnet-5-5-medium", "Claude Sonnet 5.5 (Medium)"),
    ]


def snapshot_git_status(project_path: Path) -> dict[str, str] | None:
    if not (project_path / ".git").exists():
        return None
    try:
        res = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=str(project_path),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=10,
        )
        if res.returncode != 0:
            return None
        snap: dict[str, str] = {}
        for line in res.stdout.splitlines():
            if len(line) < 4:
                continue
            status = line[:2]
            rel = line[3:].strip()
            snap[rel] = status
        return snap
    except Exception:
        return None


def diff_snapshots(before: dict[str, str] | None, after: dict[str, str] | None) -> tuple[list[str], list[str]]:
    if before is None or after is None:
        return [], []
    created: list[str] = []
    modified: list[str] = []
    for path, status in after.items():
        if path not in before:
            if "?" in status or "A" in status:
                created.append(path)
            else:
                modified.append(path)
        elif before[path] != status:
            modified.append(path)
    return created, modified


def format_changes_footer(created: list[str], modified: list[str]) -> str:
    if not created and not modified:
        return "\n\n📁 Изменений файлов: нет"
    lines = ["\n\n──────────────────"]
    if created:
        lines.append("🆕 Создано:\n" + "\n".join(f"• {p}" for p in created[:30]))
    if modified:
        lines.append("✏️ Изменено:\n" + "\n".join(f"• {p}" for p in modified[:30]))
    return "\n".join(lines)


def run_agy_prompt(
    prompt: str,
    project_path: str,
    model: str,
    mode: str = "accept-edits",
    conversation_id: str | None = None,
) -> tuple[str, str | None, list[str], list[str]]:
    proj = Path(project_path)
    before = snapshot_git_status(proj)

    cmd = [AGY_BIN, "-p", prompt, "--output-format", "json", "--model", model]
    if mode in ("plan", "accept-edits", "auto"):
        cmd.extend(["--mode", mode])
    if conversation_id:
        cmd.extend(["--conversation", conversation_id])
    else:
        cmd.extend(["--project", str(proj)])

    logger.info("Запуск: %s (cwd=%s)", " ".join(cmd[:6]), project_path)
    res = subprocess.run(
        cmd,
        cwd=str(proj),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=600,
    )

    after = snapshot_git_status(proj)
    created, modified = diff_snapshots(before, after)

    raw_out = (res.stdout or "").strip()
    new_conv_id = conversation_id
    reply_text = raw_out or (res.stderr or "").strip() or "(пустой ответ)"

    if raw_out.startswith("{"):
        try:
            data = json.loads(raw_out)
            new_conv_id = (
                data.get("conversation_id")
                or data.get("conversationId")
                or data.get("session_id")
                or new_conv_id
            )
            reply_text = (
                data.get("response")
                or data.get("result")
                or data.get("text")
                or data.get("message")
                or raw_out
            )
        except json.JSONDecodeError:
            pass

    if res.returncode != 0 and res.stderr:
        reply_text = f"⚠️ Код выхода {res.returncode}\n\n{reply_text}\n\nSTDERR:\n{res.stderr[:1000]}"

    return str(reply_text), new_conv_id, created, modified


def main_menu_keyboard(user_id: int) -> InlineKeyboardMarkup:
    u = get_user_ctx(user_id)
    chat_label = u.get("active_chat_id") or "не выбран"
    proj_label = u.get("active_project") or "не выбран"
    model_label = u.get("model") or "по умолчанию"
    mode_label = u.get("mode") or "accept-edits"
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("💬 Чаты", callback_data="menu:chats"), InlineKeyboardButton("🆕 Новый чат", callback_data="menu:new")],
        [InlineKeyboardButton(f"📁 Проект: {proj_label}", callback_data="menu:projects")],
        [InlineKeyboardButton(f"🤖 Модель: {model_label}", callback_data="menu:models")],
        [InlineKeyboardButton(f"⚙️ Режим: {mode_label}", callback_data="menu:mode")],
        [InlineKeyboardButton(f"ℹ️ Активный чат: {str(chat_label)[:14]}", callback_data="menu:status")],
    ])


async def send_long_message(update_or_msg: Any, text: str) -> None:
    chunk_size = 3900
    for i in range(0, len(text), chunk_size):
        await update_or_msg.reply_text(text[i : i + chunk_size])


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not user_allowed(update.effective_user.id if update.effective_user else None):
        await update.message.reply_text("⛔ Доступ запрещён.")
        return
    discover_projects()
    await update.message.reply_text(
        "🚀 Пульт управления Antigravity\n\nВыбери чат, проект, модель или создай новый чат:",
        reply_markup=main_menu_keyboard(update.effective_user.id),
    )


async def cmd_addproject(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not user_allowed(update.effective_user.id if update.effective_user else None):
        return
    if len(context.args) < 2:
        await update.message.reply_text("Использование: /addproject <имя> <путь_к_папке>")
        return
    name = context.args[0]
    path = " ".join(context.args[1:])
    if not Path(path).exists():
        await update.message.reply_text(f"❌ Папка не найдена: {path}")
        return
    STATE.setdefault("projects", {})[name] = str(Path(path).resolve())
    save_state(STATE)
    await update.message.reply_text(f"✅ Проект добавлен: {name} → {path}")


async def on_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    q = update.callback_query
    await q.answer()
    uid = q.from_user.id
    if not user_allowed(uid):
        await q.edit_message_text("⛔ Доступ запрещён.")
        return
    data = q.data or ""
    u = get_user_ctx(uid)

    if data == "menu:home":
        u["awaiting_new_chat_project"] = None
        save_state(STATE)
        await q.edit_message_text("🚀 Меню Antigravity:", reply_markup=main_menu_keyboard(uid))
        return

    if data == "menu:status":
        await q.edit_message_text(
            f"📌 Текущее состояние:\n"
            f"• Проект: {u.get('active_project') or 'не выбран'}\n"
            f"• Чат: {u.get('active_chat_id') or 'не выбран'}\n"
            f"• Модель: {u.get('model')}\n"
            f"• Режим: {u.get('mode') or 'accept-edits'}",
            reply_markup=InlineKeyboardMarkup([[InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")]]),
        )
        return

    if data == "menu:mode":
        cur = u.get("mode") or "accept-edits"
        modes = [
            ("plan", "plan — только план и анализ"),
            ("accept-edits", "accept-edits — сам создаёт/правит файлы"),
            ("auto", "auto — файлы + разрешённые команды"),
        ]
        rows = [
            [InlineKeyboardButton(f"{'✅ ' if m == cur else ''}{label}", callback_data=f"mode:{m}")]
            for m, label in modes
        ]
        rows.append([InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")])
        await q.edit_message_text("Выбери режим работы agy:", reply_markup=InlineKeyboardMarkup(rows))
        return

    if data.startswith("mode:"):
        m = data.split(":", 1)[1]
        if m in ("plan", "accept-edits", "auto"):
            u["mode"] = m
            save_state(STATE)
        await q.edit_message_text(
            f"✅ Режим изменён на: {u.get('mode')}",
            reply_markup=main_menu_keyboard(uid),
        )
        return

    if data == "menu:projects":
        projects = discover_projects()
        rows = [
            [InlineKeyboardButton(f"📁 {name}", callback_data=f"proj:{name}")]
            for name in projects
        ]
        rows.append([InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")])
        await q.edit_message_text("Выбери проект:", reply_markup=InlineKeyboardMarkup(rows))
        return

    if data.startswith("proj:"):
        pname = data.split(":", 1)[1]
        u["active_project"] = pname
        u["awaiting_new_chat_project"] = None
        save_state(STATE)
        await q.edit_message_text(
            f"✅ Выбран проект: {pname}\nТеперь выбери чат или нажми «Новый чат».",
            reply_markup=main_menu_keyboard(uid),
        )
        return

    if data == "menu:new":
        projects = discover_projects()
        rows = [
            [InlineKeyboardButton(f"🆕 {name}", callback_data=f"new:{name}")]
            for name in projects
        ]
        rows.append([InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")])
        await q.edit_message_text(
            "Для какого проекта создать новый чат?",
            reply_markup=InlineKeyboardMarkup(rows),
        )
        return

    if data.startswith("new:"):
        pname = data.split(":", 1)[1]
        u["active_project"] = pname
        u["active_chat_id"] = None
        u["awaiting_new_chat_project"] = pname
        save_state(STATE)
        await q.edit_message_text(
            f"🆕 Новый чат в проекте «{pname}»\n"
            f"🤖 Модель: {u.get('model')}\n\n"
            "Напиши первое сообщение — чат создастся автоматически.",
            reply_markup=InlineKeyboardMarkup([[InlineKeyboardButton("⬅️ Отмена", callback_data="menu:home")]]),
        )
        return

    if data == "menu:chats":
        chats = STATE.get("chats", [])
        if not chats:
            await q.edit_message_text(
                "Чатов пока нет. Нажми «🆕 Новый чат», чтобы создать первый.",
                reply_markup=InlineKeyboardMarkup([
                    [InlineKeyboardButton("🆕 Новый чат", callback_data="menu:new")],
                    [InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")],
                ]),
            )
            return
        rows = [
            [InlineKeyboardButton(f"💬 {c.get('title', c['id'][:10])} [{c.get('project', '?')}]", callback_data=f"chat:{c['id']}")]
            for c in reversed(chats[-20:])
        ]
        rows.append([InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")])
        await q.edit_message_text("Выбери чат:", reply_markup=InlineKeyboardMarkup(rows))
        return

    if data.startswith("chat:"):
        cid = data.split(":", 1)[1]
        chat = next((c for c in STATE.get("chats", []) if c["id"] == cid), None)
        if not chat:
            await q.edit_message_text("Чат не найден.", reply_markup=main_menu_keyboard(uid))
            return
        u["active_chat_id"] = cid
        u["active_project"] = chat.get("project")
        u["awaiting_new_chat_project"] = None
        if chat.get("model"):
            u["model"] = chat["model"]
        save_state(STATE)
        await q.edit_message_text(
            f"✅ Открыт чат: {chat.get('title', cid)}\n"
            f"📁 Проект: {chat.get('project')}\n"
            f"🤖 Модель: {u.get('model')}\n\n"
            "Просто напиши сообщение в этот чат.",
            reply_markup=InlineKeyboardMarkup([[InlineKeyboardButton("⬅️ В меню", callback_data="menu:home")]]),
        )
        return

    if data == "menu:models":
        models = await asyncio.to_thread(fetch_models)
        rows = [
            [InlineKeyboardButton(f"{'✅ ' if mid == u.get('model') else ''}{label}", callback_data=f"model:{mid}")]
            for mid, label in models
        ]
        rows.append([InlineKeyboardButton("⬅️ Назад", callback_data="menu:home")])
        await q.edit_message_text("Выбери модель:", reply_markup=InlineKeyboardMarkup(rows))
        return

    if data.startswith("model:"):
        mid = data.split(":", 1)[1]
        u["model"] = mid
        if u.get("active_chat_id"):
            for c in STATE.get("chats", []):
                if c["id"] == u["active_chat_id"]:
                    c["model"] = mid
        save_state(STATE)
        await q.edit_message_text(
            f"✅ Модель изменена на: {mid}",
            reply_markup=main_menu_keyboard(uid),
        )


async def on_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    uid = update.effective_user.id if update.effective_user else None
    if not user_allowed(uid):
        return
    text = (update.message.text or "").strip()
    if not text:
        return
    u = get_user_ctx(uid)
    projects = discover_projects()

    is_new = bool(u.get("awaiting_new_chat_project")) or not u.get("active_chat_id")
    proj_name = u.get("awaiting_new_chat_project") or u.get("active_project")
    if not proj_name or proj_name not in projects:
        await update.message.reply_text(
            "Сначала выбери проект или нажми «🆕 Новый чат».",
            reply_markup=main_menu_keyboard(uid),
        )
        return

    proj_path = projects[proj_name]
    model = u.get("model") or "gemini-helium-medium"
    mode = u.get("mode") or "accept-edits"
    conv_id = None if is_new else u.get("active_chat_id")

    status_msg = await update.message.reply_text(
        f"⏳ Выполняю в проекте «{proj_name}» ({model}, режим: {mode})..."
    )
    try:
        reply, new_conv_id, created, modified = await asyncio.to_thread(
            run_agy_prompt, text, proj_path, model, mode, conv_id
        )
    except Exception as e:
        logger.exception("Ошибка запуска agy")
        await status_msg.edit_text(f"❌ Ошибка: {e}")
        return

    if is_new and new_conv_id:
        STATE.setdefault("chats", []).append({
            "id": new_conv_id,
            "title": text[:36],
            "project": proj_name,
            "model": model,
        })
        u["active_chat_id"] = new_conv_id
        u["awaiting_new_chat_project"] = None
        save_state(STATE)

    footer = format_changes_footer(created, modified)
    await status_msg.delete()
    await send_long_message(update.message, f"{reply}{footer}")


def main() -> None:
    if not BOT_TOKEN:
        raise SystemExit("❌ Укажите BOT_TOKEN в tg_bot/.env или переменных окружения.")
    app = Application.builder().token(BOT_TOKEN).build()
    app.add_handler(CommandHandler(["start", "menu"], cmd_start))
    app.add_handler(CommandHandler("addproject", cmd_addproject))
    app.add_handler(CallbackQueryHandler(on_callback))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, on_text))
    logger.info("Бот запущен...")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
