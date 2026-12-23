// Store only the currently fitted car per grid slot. Race restarts use
// the decoded template, so no network or asynchronous work enters physics.
function storage(slot, record) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('gravity-lab-facets-v1', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('cars');
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('本地车库被占用'));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('cars', slot == null ? 'readonly' : 'readwrite');
      const store = tx.objectStore('cars');
      const op = slot == null ? store.getAll() : record ? store.put(record, slot) : store.delete(slot);
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

async function decode(record) {
  const { prepareFacetCar } = await import('./facetCar.js?v=182');
  return prepareFacetCar(record.buffer);
}

export function createWorkshop({ active, focus, racing, change, notify, labels }) {
  const $ = id => document.getElementById(id);
  const dialog = $('workshop');
  const slots = $('studio-slot');
  const apply = $('studio-apply');
  const restore = $('studio-restore');
  const cancel = $('studio-close');
  const status = $('studio-status');
  const cars = new Map();
  let frame, saving = false;

  function setCar(i, record, template) {
    const prev = cars.get(i);
    if (record) cars.set(i, { record, template });
    else cars.delete(i);
    change(i, record);
    prev?.template.dispose();
  }

  function close() {
    if (!saving) dialog.close();
  }
  dialog.oncancel = e => { if (saving) e.preventDefault(); };
  dialog.onclose = () => { frame?.remove(); frame = null; };
  cancel.onclick = close;

  function showSlot() {
    const current = cars.get(Number(slots.value))?.record;
    restore.disabled = !current || saving;
    status.textContent = current ? '已装配 · ' + current.name : '当前使用原车';
  }

  function open() {
    if (dialog.open) return;
    slots.replaceChildren(...active().map(i => new Option((i + 1) + ' 号 · ' + labels[i], i)));
    slots.value = String(focus());
    showSlot();
    apply.textContent = racing() ? '装车并重置比赛' : '装车并返回';
    restore.textContent = racing() ? '恢复原车并重置' : '恢复原车';
    apply.disabled = true;
    dialog.showModal();
    const view = document.createElement('iframe');
    view.title = '晶面工坊 V4';
    view.workshop = {
      saved: cars.get(focus())?.record,
      close,
      ready(ok) { if (view === frame) apply.disabled = saving || !ok; },
    };
    view.src = './studio/index.html?v=177';
    frame = view;
    dialog.append(view);
  }

  // The target selector changes the destination, not the draft being edited.
  slots.onchange = showSlot;
  async function install(original) {
    if (saving) return;
    const i = Number(slots.value);
    const ready = !apply.disabled;
    saving = apply.disabled = slots.disabled = restore.disabled = cancel.disabled = true;
    status.textContent = original ? '正在恢复原车…' : '正在装配…';
    let warning = '';
    try {
      const record = original ? null : structuredClone(await frame.workshop.build());
      if (record) record.slot = i;
      const template = record ? await decode(record) : null;
      try {
        await storage(i, record);
      } catch (error) {
        console.warn('本地车库写入失败', error);
        warning = ' · 保存失败，本次有效';
      }
      setCar(i, record, template);
      saving = false;
      close();
      notify((i + 1) + ' 号车 · ' + (record ? '已装配 ' + record.name : '已恢复原车') + warning);
    } catch (error) {
      console.error(error);
      status.textContent = '装车失败，请检查模型或换车重试';
    } finally {
      saving = slots.disabled = cancel.disabled = false;
      apply.disabled = !ready;
      restore.disabled = !cars.has(i);
    }
  }
  apply.onclick = () => install(false);
  restore.onclick = () => install(true);
  $('btn-studio').onclick = open;
  return {
    get opened() { return dialog.open; },
    model(i) { return cars.get(i)?.template; },
    async restore() {
      const records = await storage().catch(() => []);
      for (const record of records) {
        if (!Number.isInteger(record.slot) || record.slot < 0 || record.slot >= labels.length) continue;
        try {
          setCar(record.slot, record, await decode(record));
        } catch (error) {
          console.warn('跳过无法读取的晶面车', error);
        }
      }
    },
  };
}
