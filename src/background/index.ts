async function menu() {
  const { en } = await chrome.storage.local.get("en");
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: "selection",
    title: en ? "Export selection" : "导出所选内容",
    contexts: ["selection"],
  });
}
chrome.runtime.onInstalled.addListener(menu);
chrome.storage.onChanged.addListener((change) => {
  if (change.en) void menu();
});
async function openPreview(tab?: chrome.tabs.Tab, mode = "article", frame = 0) {
  if (!tab?.id) return;
  await chrome.windows.create({
    type: "popup",
    width: 680,
    height: 820,
    url: chrome.runtime.getURL(
      "popup/index.html?tab=" + tab.id + "&mode=" + mode + "&frame=" + frame,
    ),
  });
}
chrome.action.onClicked.addListener((t) => openPreview(t));
chrome.contextMenus.onClicked.addListener((i, t) =>
  openPreview(t, "selection", i.frameId),
);
chrome.commands.onCommand.addListener(async (_, t) =>
  openPreview(
    t ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
    "quick",
  ),
);
