import { eventSource, event_types, reloadCurrentChat, saveSettingsDebounced } from "../../../script.js";
import { extension_settings } from "../../../extensions.js";
import { getScriptsByType, saveScriptsByType, SCRIPT_TYPES } from "../../../extensions/regex/engine.js";

const MODULE = "sleepy_archive";
const CATALOG_URL = new URL("./catalog.json", import.meta.url);
const GLOBAL = SCRIPT_TYPES.GLOBAL;

let catalog = null;
let root = null;
let initialized = false;

function notify(message, type = "success") {
    const fn = globalThis.toastr?.[type] ?? globalThis.toastr?.info;
    if (typeof fn === "function") fn(message, "sleepy archive");
}

async function loadCatalog() {
    const response = await fetch(CATALOG_URL);
    if (!response.ok) throw new Error(`Не удалось загрузить каталог: ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.packs)) throw new Error("Некорректный catalog.json");
    return data;
}

async function importPack(pack) {
    const response = await fetch(new URL(pack.file, import.meta.url));
    if (!response.ok) throw new Error(`Не удалось загрузить ${pack.file}: ${response.status}`);
    const scripts = await response.json();
    if (!Array.isArray(scripts)) throw new Error(`Файл ${pack.file} должен содержать массив Regex Scripts`);

    const valid = scripts.filter(script =>
        script && typeof script.scriptName === "string" &&
        typeof script.findRegex === "string" &&
        typeof script.replaceString === "string"
    );
    if (valid.length !== scripts.length) {
        console.warn("[sleepy archive] Некоторые записи Regex пропущены: неверная структура.");
    }

    const current = getScriptsByType(GLOBAL);
    const knownIds = new Set(current.map(script => script.id).filter(Boolean));
    const additions = valid
        .filter(script => !script.id || !knownIds.has(script.id))
        .map(script => ({ ...script, disabled: Boolean(script.disabled) }));

    if (additions.length) {
        await saveScriptsByType([...current, ...additions], GLOBAL);
    }

    return { total: valid.length, added: additions.length };
}

function getPackScripts(pack) {
    const ids = new Set((pack.scriptIds ?? []).filter(Boolean));
    const current = getScriptsByType(GLOBAL);
    return current.filter(script => ids.has(script.id));
}

function buildUI() {
    const target = document.querySelector("#extensions_settings") || document.querySelector("#extensions_settings2");
    if (!target) return false;

    root?.remove();
    root = document.createElement("section");
    root.id = "sleepy_archive_settings";
    root.className = "sleepy-archive";

    const header = document.createElement("div");
    header.className = "sleepy-archive__heading";
    header.innerHTML = `
      <div class="sleepy-archive__sigil" aria-hidden="true">☾</div>
      <div class="sleepy-archive__heading-copy">
        <div class="sleepy-archive__eyebrow">a little library of appearances</div>
        <div class="sleepy-archive__title">sleepy archive</div>
        <div class="sleepy-archive__subtitle">коллекция regex-оформлений</div>
      </div>
      <span class="sleepy-archive__sparkle" aria-hidden="true">✧</span>`;

    const body = document.createElement("div");
    body.className = "sleepy-archive__body";

    const intro = document.createElement("p");
    intro.className = "sleepy-archive__intro";
    intro.textContent = "Выбирай, какие элементы оформления должны работать. Изменения сохраняются автоматически.";
    body.append(intro);

    const toolbar = document.createElement("div");
    toolbar.className = "sleepy-archive__toolbar";

    const enableAll = document.createElement("button");
    enableAll.type = "button";
    enableAll.className = "sleepy-archive__action";
    enableAll.textContent = "включить всё";

    const disableAll = document.createElement("button");
    disableAll.type = "button";
    disableAll.className = "sleepy-archive__action sleepy-archive__action--quiet";
    disableAll.textContent = "выключить всё";

    toolbar.append(enableAll, disableAll);
    body.append(toolbar);

    const list = document.createElement("div");
    list.className = "sleepy-archive__packs";
    body.append(list);

    const footer = document.createElement("div");
    footer.className = "sleepy-archive__footer";
    footer.textContent = "୨୧  изменения применяются после обновления текущего чата  ୨୧";
    body.append(footer);

    root.append(header, body);
    target.append(root);

    const render = () => {
        list.replaceChildren();
        const current = getScriptsByType(GLOBAL);

        for (const pack of catalog.packs) {
            const ids = new Set(pack.scriptIds ?? []);
            const packScripts = current.filter(script => ids.has(script.id));
            const card = document.createElement("article");
            card.className = "sleepy-archive__pack";

            const top = document.createElement("div");
            top.className = "sleepy-archive__pack-top";

            const titleWrap = document.createElement("div");
            const title = document.createElement("div");
            title.className = "sleepy-archive__pack-title";
            title.textContent = pack.name;
            const description = document.createElement("div");
            description.className = "sleepy-archive__pack-description";
            description.textContent = pack.description ?? "";
            titleWrap.append(title, description);

            const packToggle = document.createElement("button");
            packToggle.type = "button";
            packToggle.className = "sleepy-archive__pack-toggle";
            const allOn = packScripts.length > 0 && packScripts.every(script => !script.disabled);
            packToggle.textContent = allOn ? "выключить набор" : "включить набор";
            packToggle.addEventListener("click", async () => {
                const shouldEnable = !packScripts.every(script => !script.disabled);
                for (const script of packScripts) script.disabled = !shouldEnable;
                await saveScriptsByType(current, GLOBAL);
                render();
                await refreshChat();
            });

            top.append(titleWrap, packToggle);
            card.append(top);

            const counter = document.createElement("div");
            counter.className = "sleepy-archive__counter";
            counter.textContent = `${packScripts.filter(script => !script.disabled).length} / ${packScripts.length} включено`;
            card.append(counter);

            const scriptList = document.createElement("div");
            scriptList.className = "sleepy-archive__script-list";

            for (const script of packScripts) {
                const label = document.createElement("label");
                label.className = "sleepy-archive__script";

                const checkbox = document.createElement("input");
                checkbox.type = "checkbox";
                checkbox.checked = !script.disabled;
                checkbox.addEventListener("change", async () => {
                    script.disabled = !checkbox.checked;
                    await saveScriptsByType(current, GLOBAL);
                    counter.textContent = `${packScripts.filter(item => !item.disabled).length} / ${packScripts.length} включено`;
                    packToggle.textContent = packScripts.length && packScripts.every(item => !item.disabled)
                        ? "выключить набор" : "включить набор";
                    await refreshChat();
                });

                const name = document.createElement("span");
                name.className = "sleepy-archive__script-name";
                name.textContent = script.scriptName;

                label.append(checkbox, name);
                scriptList.append(label);
            }

            card.append(scriptList);
            list.append(card);
        }
    };

    enableAll.addEventListener("click", async () => {
        const current = getScriptsByType(GLOBAL);
        for (const pack of catalog.packs) {
            const ids = new Set(pack.scriptIds ?? []);
            current.forEach(script => { if (ids.has(script.id)) script.disabled = false; });
        }
        await saveScriptsByType(current, GLOBAL);
        render();
        await refreshChat();
    });

    disableAll.addEventListener("click", async () => {
        const current = getScriptsByType(GLOBAL);
        for (const pack of catalog.packs) {
            const ids = new Set(pack.scriptIds ?? []);
            current.forEach(script => { if (ids.has(script.id)) script.disabled = true; });
        }
        await saveScriptsByType(current, GLOBAL);
        render();
        await refreshChat();
    });

    render();
    return true;
}

async function refreshChat() {
    try {
        if (typeof reloadCurrentChat === "function") await reloadCurrentChat();
    } catch (error) {
        console.warn("[sleepy archive] Не удалось обновить текущий чат:", error);
        notify("Настройки сохранены. Перезагрузи чат, чтобы увидеть изменения.", "info");
    }
}

async function init() {
    if (initialized) return;
    initialized = true;

    try {
        catalog = await loadCatalog();
        extension_settings[MODULE] ??= { version: 1 };
        let importedAny = false;

        for (const pack of catalog.packs) {
            const result = await importPack(pack);
            pack.scriptIds = (await (await fetch(new URL(pack.file, import.meta.url))).json()).map(script => script.id).filter(Boolean);
            if (result.added) importedAny = true;
            console.info(`[sleepy archive] ${pack.name}: ${result.added} новых из ${result.total} Regex Scripts`);
        }

        if (importedAny) saveSettingsDebounced();

        if (!buildUI()) {
            const observer = new MutationObserver(() => {
                if (buildUI()) observer.disconnect();
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
    } catch (error) {
        console.error("[sleepy archive] Ошибка запуска:", error);
        notify("Не удалось загрузить библиотеку Regex. Подробности — в консоли.", "error");
    }
}

eventSource.on(event_types.APP_READY, init);
if (document.readyState !== "loading" && (document.querySelector("#extensions_settings") || document.querySelector("#extensions_settings2"))) {
    init();
}
