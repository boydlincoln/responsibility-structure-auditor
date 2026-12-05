/*!
 * 责任结构诊断器 · 本地存储与文件读写
 * 浏览器直接打开（file://）也能用；localStorage 不可用时优雅降级为“仅本次有效”。
 */
(function (root) {
  'use strict';

  var KEY = 'resp-graph:v1';

  function canPersist() {
    try {
      var probe = '__resp_graph_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch (e) {
      return false;
    }
  }

  function save(state) {
    if (!canPersist()) return false;
    try {
      var payload = {
        app: 'resp-graph',
        version: 1,
        savedAt: new Date().toISOString(),
        tasks: state.tasks,
        settings: state.settings,
        feedback: state.feedback
      };
      window.localStorage.setItem(KEY, JSON.stringify(payload));
      return true;
    } catch (e) {
      return false;
    }
  }

  function load() {
    if (!canPersist()) return null;
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.tasks)) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function clear() {
    try {
      window.localStorage.removeItem(KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function download(filename, text) {
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 0);
  }

  function readFile(file, onDone, onError) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        onDone(String(reader.result || ''));
      } catch (e) {
        onError(e);
      }
    };
    reader.onerror = function () { onError(reader.error || new Error('读取文件失败')); };
    reader.readAsText(file, 'utf-8');
  }

  root.ResStore = {
    canPersist: canPersist,
    save: save,
    load: load,
    clear: clear,
    download: download,
    readFile: readFile,
    KEY: KEY
  };
})(typeof window !== 'undefined' ? window : this);
