/*!
 * 责任结构诊断器 · 界面语言
 * 只做一件轻量的事：提供内联中英文案选择，并把语言同步给内核。
 * 中文在前、英文在后，调用处一眼能看出两种语言。
 */
(function (root) {
  'use strict';

  var KEY = 'resp-graph:locale';
  var locale = 'zh';
  try {
    if (window.localStorage.getItem(KEY) === 'en') locale = 'en';
  } catch (e) { /* 忽略 */ }

  function t(zh, en) {
    return locale === 'en' ? en : zh;
  }

  function applyToCore() {
    if (root.RespCore && root.RespCore.setLocale) root.RespCore.setLocale(locale);
  }

  function setLocale(next) {
    locale = next === 'en' ? 'en' : 'zh';
    try {
      window.localStorage.setItem(KEY, locale);
    } catch (e) { /* 忽略 */ }
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    applyToCore();
  }

  applyToCore();

  root.ResI18n = {
    t: t,
    setLocale: setLocale,
    toggle: function () { setLocale(locale === 'en' ? 'zh' : 'en'); },
    getLocale: function () { return locale; }
  };
})(typeof window !== 'undefined' ? window : this);
