(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  var DB_NAME = 'ml_lab_exam_db_v2';
  var STORE_NAME = 'attempts';
  var DB_VERSION = 1;
  var LS_KEY = 'ml_lab_attempts_v2';
  var MOCK_SESSION_KEY = 'ml_lab_mock_draft_config_v2';
  var CHANNEL_NAME = 'ml_lab_attempt_sync_v2';

  var activeMode = 'memory';
  var memoryStore = {};
  var probePromise = null;

  function RevisionConflictError(message) {
    this.name = 'RevisionConflictError';
    this.message = message || 'Phiên làm bài đã được cập nhật ở một tab khác.';
  }
  RevisionConflictError.prototype = Object.create(Error.prototype);

  function isValidAttemptSchema(obj) {
    return Boolean(
      obj &&
        typeof obj === 'object' &&
        typeof obj.id === 'string' &&
        typeof obj.status === 'string' &&
        Array.isArray(obj.questions) &&
        obj.answers &&
        typeof obj.answers === 'object' &&
        typeof obj.startedAt === 'number' &&
        (typeof obj.deadlineAt === 'number' ||
          (obj.deadlineAt === null && obj.studyMode === 'practice')),
    );
  }

  function testLocalStorage() {
    try {
      if (typeof localStorage === 'undefined') return false;
      var k = '__ml_lab_probe__';
      localStorage.setItem(k, '1');
      var val = localStorage.getItem(k);
      localStorage.removeItem(k);
      return val === '1';
    } catch (_err) {
      return false;
    }
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB không khả dụng.'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('startedAt', 'startedAt', { unique: false });
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('Không thể mở IndexedDB.'));
      };
    });
  }

  function testIndexedDb() {
    return openDb()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var probeId = '__ml_lab_probe__';
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          store.put({ id: probeId, _probe: true });
          var getReq = store.get(probeId);
          getReq.onsuccess = function () {
            var ok = Boolean(getReq.result && getReq.result._probe === true);
            store.delete(probeId);
            tx.oncomplete = function () {
              db.close();
              resolve(ok);
            };
          };
          tx.onerror = function () {
            db.close();
            reject(tx.error || new Error('IndexedDB probe failed'));
          };
        });
      })
      .catch(function () {
        return false;
      });
  }

  function initStorage() {
    if (probePromise) return probePromise;
    probePromise = testIndexedDb().then(function (idbOk) {
      if (idbOk) {
        activeMode = 'indexeddb';
        return activeMode;
      }
      if (testLocalStorage()) {
        activeMode = 'localStorage';
        return activeMode;
      }
      activeMode = 'memory';
      return activeMode;
    });
    return probePromise;
  }

  function getStorageMode() {
    return activeMode;
  }

  function isPersistent() {
    return activeMode === 'indexeddb' || activeMode === 'localStorage';
  }

  function readLocalMap() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function writeLocalMap(map) {
    localStorage.setItem(LS_KEY, JSON.stringify(map));
  }

  function broadcastUpdate(attempt) {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel(CHANNEL_NAME);
        ch.postMessage({
          type: 'ATTEMPT_UPDATED',
          attemptId: attempt.id,
          revision: attempt.revision,
        });
        ch.close();
      }
    } catch (_err) {
      // ignore
    }
  }

  function subscribeAttemptUpdates(onUpdate) {
    var cleanups = [];
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        var ch = new BroadcastChannel(CHANNEL_NAME);
        ch.onmessage = function (ev) {
          if (ev.data && ev.data.type === 'ATTEMPT_UPDATED') {
            onUpdate({ attemptId: ev.data.attemptId, revision: Number(ev.data.revision) });
          }
        };
        cleanups.push(function () {
          ch.close();
        });
      } catch (_err) {
        // ignore
      }
    }
    if (typeof window !== 'undefined') {
      var onStorage = function (ev) {
        if (ev.key === LS_KEY) {
          onUpdate({ attemptId: null, revision: 0 });
        }
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(function () {
        window.removeEventListener('storage', onStorage);
      });
    }
    return function () {
      for (var i = 0; i < cleanups.length; i += 1) {
        cleanups[i]();
      }
    };
  }

  function getAttempt(id) {
    return initStorage().then(function (mode) {
      if (mode === 'memory') {
        var m = memoryStore[id];
        return isValidAttemptSchema(m) ? m : null;
      }
      if (mode === 'localStorage') {
        var map = readLocalMap();
        var item = map[id];
        return isValidAttemptSchema(item) ? item : null;
      }
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var req = tx.objectStore(STORE_NAME).get(id);
          req.onsuccess = function () {
            db.close();
            resolve(isValidAttemptSchema(req.result) ? req.result : null);
          };
          req.onerror = function () {
            db.close();
            reject(req.error || new Error('Lỗi đọc lượt thi.'));
          };
        });
      });
    });
  }

  function listAttempts() {
    return initStorage().then(function (mode) {
      if (mode === 'memory') {
        return Object.values(memoryStore)
          .filter(isValidAttemptSchema)
          .sort(function (a, b) {
            return b.startedAt - a.startedAt;
          });
      }
      if (mode === 'localStorage') {
        return Object.values(readLocalMap())
          .filter(isValidAttemptSchema)
          .sort(function (a, b) {
            return b.startedAt - a.startedAt;
          });
      }
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            db.close();
            var items = (req.result || []).filter(isValidAttemptSchema);
            items.sort(function (a, b) {
              return b.startedAt - a.startedAt;
            });
            resolve(items);
          };
          req.onerror = function () {
            db.close();
            reject(req.error || new Error('Lỗi đọc lịch sử.'));
          };
        });
      });
    });
  }

  function saveAttempt(attempt, expectedPrevRevision) {
    if (!isValidAttemptSchema(attempt)) {
      return Promise.reject(new Error('Dữ liệu lượt thi không hợp lệ.'));
    }
    return initStorage().then(function (mode) {
      if (mode === 'memory') {
        var existingMem = memoryStore[attempt.id];
        if (
          existingMem &&
          expectedPrevRevision !== undefined &&
          existingMem.revision > expectedPrevRevision
        ) {
          return Promise.reject(new RevisionConflictError());
        }
        memoryStore[attempt.id] = attempt;
        broadcastUpdate(attempt);
        return attempt;
      }

      if (mode === 'localStorage') {
        var map = readLocalMap();
        var existingLs = map[attempt.id];
        if (
          existingLs &&
          expectedPrevRevision !== undefined &&
          existingLs.revision > expectedPrevRevision
        ) {
          return Promise.reject(new RevisionConflictError());
        }
        if (existingLs && existingLs.status !== 'active' && attempt.status === 'active') {
          return Promise.reject(
            new RevisionConflictError('Bài thi đã kết thúc ở một tab khác.'),
          );
        }
        map[attempt.id] = attempt;
        writeLocalMap(map);
        broadcastUpdate(attempt);
        return attempt;
      }

      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          var getReq = store.get(attempt.id);

          getReq.onsuccess = function () {
            var existing = getReq.result;
            if (
              existing &&
              expectedPrevRevision !== undefined &&
              existing.revision > expectedPrevRevision
            ) {
              tx.abort();
              reject(new RevisionConflictError());
              return;
            }
            if (existing && existing.status !== 'active' && attempt.status === 'active') {
              tx.abort();
              reject(new RevisionConflictError('Bài thi đã kết thúc ở một tab khác.'));
              return;
            }
            store.put(attempt);
          };

          getReq.onerror = function () {
            reject(getReq.error || new Error('Lỗi kiểm tra phiên bản bài làm.'));
          };
          tx.oncomplete = function () {
            db.close();
            broadcastUpdate(attempt);
            resolve(attempt);
          };
          tx.onerror = function () {
            db.close();
            if (tx.error) reject(tx.error);
          };
        });
      });
    });
  }

  function clearAllAttempts() {
    return initStorage().then(function (mode) {
      if (mode === 'memory') {
        memoryStore = {};
        return;
      }
      if (mode === 'localStorage') {
        localStorage.removeItem(LS_KEY);
        return;
      }
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = function () {
            db.close();
            resolve();
          };
          tx.onerror = function () {
            db.close();
            reject(tx.error || new Error('Không thể xóa lịch sử.'));
          };
        });
      });
    });
  }

  function exportAttemptsJson() {
    return listAttempts().then(function (items) {
      return JSON.stringify(
        {
          app: 'ML Lab',
          exportedAt: new Date().toISOString(),
          attempts: items,
        },
        null,
        2,
      );
    });
  }

  function importAttemptsJson(jsonText) {
    var parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_err) {
      return Promise.reject(new Error('File JSON không hợp lệ.'));
    }

    var incoming = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.attempts)
        ? parsed.attempts
        : null;

    if (!incoming) {
      return Promise.reject(new Error('Không tìm thấy danh sách attempts trong file JSON.'));
    }

    var validItems = incoming.filter(isValidAttemptSchema);
    if (validItems.length === 0 && incoming.length > 0) {
      return Promise.reject(new Error('Không có lượt thi nào đúng định dạng hợp lệ.'));
    }

    return listAttempts().then(function (existingList) {
      var byId = new Map();
      for (var i = 0; i < existingList.length; i += 1) {
        byId.set(existingList[i].id, existingList[i]);
      }

      var importedCount = 0;
      var chain = Promise.resolve();

      validItems.forEach(function (item) {
        var current = byId.get(item.id);
        if (!current || (item.revision || 0) >= (current.revision || 0)) {
          chain = chain.then(function () {
            return saveAttempt(item).then(function () {
              importedCount += 1;
            });
          });
        }
      });

      return chain.then(function () {
        return { importedCount: importedCount, totalInFile: incoming.length };
      });
    });
  }

  function getDefaultMockConfig() {
    var Constants = MLLab.Constants;
    return {
      examType: 'final',
      studyMode: 'exam',
      practiceTimerEnabled: false,
      questionCount: 40,
      blueprintMode: 'latest_reliable',
      referenceSource: undefined,
      poolScope: 'same_exam_type',
      onlyGradable: false,
      durationSeconds: Constants.DEFAULT_DURATION_SECONDS.final,
      submissionPolicy: 'manual_per_question',
      shuffleOptions: false,
    };
  }

  function loadMockConfig() {
    var def = getDefaultMockConfig();
    try {
      var raw = sessionStorage.getItem(MOCK_SESSION_KEY);
      if (!raw) return def;
      return Object.assign({}, def, JSON.parse(raw));
    } catch (_err) {
      return def;
    }
  }

  function saveMockConfig(config) {
    try {
      sessionStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(config));
    } catch (_err) {
      // ignore
    }
  }

  MLLab.Storage = {
    RevisionConflictError: RevisionConflictError,
    isValidAttemptSchema: isValidAttemptSchema,
    initStorage: initStorage,
    getStorageMode: getStorageMode,
    isPersistent: isPersistent,
    subscribeAttemptUpdates: subscribeAttemptUpdates,
    getAttempt: getAttempt,
    listAttempts: listAttempts,
    saveAttempt: saveAttempt,
    clearAllAttempts: clearAllAttempts,
    exportAttemptsJson: exportAttemptsJson,
    importAttemptsJson: importAttemptsJson,
    getDefaultMockConfig: getDefaultMockConfig,
    loadMockConfig: loadMockConfig,
    saveMockConfig: saveMockConfig,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MLLab.Storage;
  }
})(typeof window !== 'undefined' ? window : globalThis);
