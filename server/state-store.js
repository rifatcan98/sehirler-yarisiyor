import fs from 'node:fs';
import path from 'node:path';

/**
 * Zero-dependency JSON snapshot store so an accidental restart (closed
 * terminal, crash, Windows update) never loses an active broadcast round.
 *
 * - Writes are throttled: a burst of gifts produces at most one write per
 *   `minIntervalMs`, while continuous activity still saves regularly.
 * - Writes are atomic where the OS allows it (temp file + rename), so a
 *   crash mid-write never leaves a half-written state.json behind.
 * - A corrupt file is moved aside (`state.corrupt-<ts>.json`) instead of
 *   blocking startup.
 */
export class StateStore {
  constructor({ filePath, minIntervalMs = 2000, logger = console } = {}) {
    if (!filePath) throw new Error('StateStore: filePath gerekli.');
    this.filePath = path.resolve(filePath);
    this.minIntervalMs = minIntervalMs;
    this.logger = logger;
    this.lastSavedAt = null;
    this.lastError = null;
    this._getData = null;
    this._timer = null;
    this._lastWriteMs = 0;
  }

  load() {
    let raw;
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') {
        this.lastError = err.message;
        this.logger.warn?.(`[kayıt] ${this.filePath} okunamadı: ${err.message}`);
      }
      return null;
    }

    try {
      return JSON.parse(raw);
    } catch (err) {
      const backup = this.filePath.replace(/\.json$/i, '') + `.corrupt-${Date.now()}.json`;
      try {
        fs.renameSync(this.filePath, backup);
      } catch {
        // ignore: the next save overwrites the file anyway
      }
      this.lastError = err.message;
      this.logger.warn?.(`[kayıt] Bozuk kayıt dosyası ${path.basename(backup)} olarak ayrıldı.`);
      return null;
    }
  }

  /**
   * Marks the state as changed. `getData` is called lazily right before the
   * write, so it always serializes the latest state.
   */
  scheduleSave(getData) {
    this._getData = getData;
    if (this._timer) return;
    const wait = Math.max(0, this.minIntervalMs - (Date.now() - this._lastWriteMs));
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, wait);
    this._timer.unref?.();
  }

  /** Writes pending changes immediately (used on shutdown). */
  flush() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    const getData = this._getData;
    if (!getData) return false;
    this._getData = null;
    return this.save(getData());
  }

  save(data) {
    this._lastWriteMs = Date.now();
    const json = JSON.stringify(data);
    const tmpPath = `${this.filePath}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(tmpPath, json, 'utf8');
      try {
        fs.renameSync(tmpPath, this.filePath);
      } catch {
        // Windows: antivirus or an open editor can lock the target; fall back
        // to a direct write.
        fs.writeFileSync(this.filePath, json, 'utf8');
        fs.rmSync(tmpPath, { force: true });
      }
      this.lastSavedAt = Date.now();
      this.lastError = null;
      return true;
    } catch (err) {
      this.lastError = err.message;
      this.logger.warn?.(`[kayıt] Kaydedilemedi: ${err.message}`);
      return false;
    }
  }

  getStatus() {
    return {
      enabled: true,
      lastSavedAt: this.lastSavedAt,
      error: this.lastError
    };
  }
}
