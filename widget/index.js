const host = window.CanvasTTYPlugin;
const elements = Object.fromEntries(
  [
    "status",
    "message",
    "error",
    "open",
    "windows",
    "refresh",
    "attach",
    "detach",
  ].map((id) => [id, document.getElementById(id)]),
);
const copy = {
  en: {
    open: "Open in canvas",
    refresh: "Refresh",
    attach: "Embed window",
    detach: "Return to desktop",
    ready: "Choose a window",
    running: "Embedded",
    loading: "Loading…",
    empty:
      "Start the desktop application, then press Refresh. The selected window will be remembered for the next launch. Returning it to the desktop does not close the app.",
    missing: "No desktop window found.",
    unsupported:
      "This plugin needs the desktop:embed and storage SDK capabilities and a Windows host. Update CanvasTTY to a build with native window support.",
    home: "Open the desktop canvas card.",
    error: "Could not access the desktop window.",
  },
  ru: {
    open: "Открыть в канвасе",
    refresh: "Обновить",
    attach: "Встроить окно",
    detach: "Вернуть на рабочий стол",
    ready: "Выберите окно",
    running: "Встроено",
    loading: "Загрузка…",
    empty:
      "Запустите приложение и нажмите «Обновить». Выбранное окно сохранится до следующего запуска. Возврат на рабочий стол не закрывает приложение.",
    missing: "Окна приложений не найдены.",
    unsupported:
      "Плагину нужны SDK desktop:embed и storage, а также Windows. Обновите CanvasTTY до сборки со встраиванием окон.",
    home: "Открыть карточку приложения в канвасе.",
    error: "Не удалось получить доступ к окну приложения.",
  },
};
let locale = "en",
  home = true,
  attached = false,
  busy = false,
  candidates = [],
  timer = null,
  visible = true,
  initialized = false,
  savedWindow = null;
const text = () => copy[locale];
const supports = () =>
  Boolean(
    host?.desktopWindows?.list &&
      host.desktopWindows.attach &&
      host.desktopWindows.detach &&
      host.desktopWindows.status &&
      host.storage?.get &&
      host.storage?.set,
  );
function render() {
  document.body.dataset.home = String(home);
  document.body.dataset.attached = String(attached);
  elements.status.textContent = busy
    ? text().loading
    : attached
      ? text().running
      : text().ready;
  for (const action of ["open", "refresh", "attach", "detach"]) {
    elements[action].textContent = text()[action];
    elements[action].disabled = busy;
  }
  elements.open.hidden = !home;
  elements.refresh.hidden = home || attached;
  elements.attach.hidden = home || attached;
  elements.detach.hidden = home || !attached;
  elements.windows.hidden = home || attached;
  elements.windows.setAttribute(
    "aria-label",
    locale === "ru" ? "Окно приложения" : "Desktop application window",
  );
  elements.attach.disabled = busy || !candidates.length || !supports();
  elements.message.textContent = home
    ? text().home
    : !supports()
      ? text().unsupported
      : text().empty;
}
function failure(error) {
  elements.error.textContent =
    error instanceof Error ? error.message : text().error;
  elements.error.hidden = false;
}
async function action(callback) {
  if (busy) return;
  busy = true;
  elements.error.hidden = true;
  render();
  try {
    await callback();
  } catch (error) {
    failure(error);
  } finally {
    busy = false;
    render();
  }
}
function sameWindow(item, saved) {
  return item.process === saved?.process && item.title === saved?.title;
}
async function restoreWindow() {
  if (attached || !savedWindow) return;
  const matches = candidates.filter((item) => sameWindow(item, savedWindow));
  if (matches.length !== 1) return;
  await host.desktopWindows.attach(matches[0].id, 104);
  attached = true;
}
async function refresh() {
  if (!supports()) {
    render();
    return;
  }
  candidates = await host.desktopWindows.list();
  elements.windows.replaceChildren();
  for (const item of candidates) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.title;
    elements.windows.append(option);
  }
  if (!candidates.length) {
    elements.error.textContent = text().missing;
    elements.error.hidden = false;
  }
  await restoreWindow();
}
function schedule() {
  if (timer !== null) clearTimeout(timer);
  if (!visible || home || !supports()) return;
  timer = setTimeout(async () => {
    if (!busy) {
      try {
        attached = Boolean((await host.desktopWindows.status()).attached);
        render();
      } catch (error) {
        failure(error);
      }
    }
    schedule();
  }, 2000);
}
elements.open.addEventListener(
  "click",
  () => void action(() => host.canvas.open("codex-desktop-canvas")),
);
elements.refresh.addEventListener("click", () => void action(refresh));
elements.attach.addEventListener(
  "click",
  () =>
    void action(async () => {
      const selected = candidates.find((item) => item.id === elements.windows.value);
      await host.desktopWindows.attach(elements.windows.value, 104);
      attached = true;
      savedWindow = selected ? { process: selected.process, title: selected.title } : null;
      await host.storage.set("selectedWindow", savedWindow);
      schedule();
    }),
);
elements.detach.addEventListener(
  "click",
  () =>
    void action(async () => {
      await host.desktopWindows.detach();
      attached = false;
      savedWindow = null;
      await host.storage.set("selectedWindow", null);
      await refresh();
    }),
);
host.onContext((context) => {
  locale = context.appearance.locale === "ru" ? "ru" : "en";
  home = context.contribution.kind === "home-widget";
  document.documentElement.lang = locale;
  document.documentElement.dataset.palette = context.appearance.palette;
  render();
  if (!initialized) {
    initialized = true;
    if (!home) {
      void action(async () => {
        savedWindow = await host.storage.get("selectedWindow");
        await refresh();
      }).finally(schedule);
    }
  }
});
host.onVisibilityChange?.((state) => {
  visible = state === "visible";
  schedule();
});
window.addEventListener("pagehide", () => {
  if (timer !== null) clearTimeout(timer);
});
host.ready();
render();
