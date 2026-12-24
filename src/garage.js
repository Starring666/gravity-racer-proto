// Keep vehicles already fitted in the former studio, without opening its editor.
export async function loadGarage(cars, labels) {
  const models = new Map();
  try {
    const records = await new Promise((resolve, reject) => {
      const open = indexedDB.open('gravity-lab-facets-v1', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('cars');
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error('本地车库被占用'));
      open.onsuccess = () => {
        const db = open.result;
        const request = db.transaction('cars').objectStore('cars').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        db.close();
      };
    });
    if (!records.length) return models;
    const { prepareFacetCar } = await import('./facetCar.js?v=182');
    for (const record of records) {
      const i = record.slot;
      if (!Number.isInteger(i) || !cars[i]) continue;
      try {
        const template = await prepareFacetCar(record.buffer);
        models.set(i, template);
        const meta = cars[i];
        const color = record.settings?.color;
        if (record.name) {
          labels[i] = meta.name = record.name.slice(0, 14);
          meta.code = 'V4' + (i + 1);
          meta.pitName = record.name;
          document.querySelector('#car-tune-selector [data-car="' + i + '"]').textContent = labels[i];
        }
        if (/^#[0-9a-f]{6}$/i.test(color)) {
          meta.colorCss = color;
          meta.paintColor = Number.parseInt(color.slice(1), 16);
        }
      } catch (error) {
        console.warn('跳过无法读取的晶面车', error);
      }
    }
  } catch (error) {
    console.warn('无法读取本地车库', error);
  }
  return models;
}
