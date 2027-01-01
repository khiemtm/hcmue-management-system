"""Embedded Full Web Portal Page (PyQt6-WebEngine) synced with ApiClient session cookies."""

from __future__ import annotations

import os
import webbrowser
from typing import Optional
from urllib.parse import urlparse

from PyQt6.QtCore import QByteArray, QUrl, Qt
from PyQt6.QtNetwork import QNetworkCookie
from PyQt6.QtWidgets import (
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QProgressBar,
    QVBoxLayout,
    QWidget,
)

from .api import ApiClient
from .theme import make_btn, show_toast

try:
    from PyQt6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineSettings
    from PyQt6.QtWebEngineWidgets import QWebEngineView

    HAS_WEBENGINE = True
except Exception:
    HAS_WEBENGINE = False


class WebPortalPage(QWidget):
    """Full HCMUE Web Portal embedded directly inside the Windows desktop shell."""

    def __init__(self, api: ApiClient, parent=None):
        super().__init__(parent)
        self.api = api
        self.view: Optional[QWebEngineView] = None
        self._loaded_once = False
        self._build_ui()

    def _initial_url(self) -> str:
        base = self.api.server_url.rstrip("/")
        sess = self.api.session
        if sess is None:
            return f"{base}/login"
        if sess.is_student and not sess.can_manage_attendance:
            return f"{base}/admin/portal"
        return f"{base}/admin"

    def _build_ui(self) -> None:
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)

        # Compact navigation strip
        bar = QFrame()
        bar.setStyleSheet("background-color: #FFFFFF; border-bottom: 1px solid #E2E8F0;")
        bar.setFixedHeight(42)
        bl = QHBoxLayout(bar)
        bl.setContentsMargins(12, 4, 12, 4)
        bl.setSpacing(6)

        self.btn_back = make_btn("←", "OutlineBtn", self._go_back)
        self.btn_back.setFixedWidth(36)
        self.btn_back.setToolTip("Quay lại")
        self.btn_fwd = make_btn("→", "OutlineBtn", self._go_forward)
        self.btn_fwd.setFixedWidth(36)
        self.btn_fwd.setToolTip("Tiến tới")
        self.btn_reload = make_btn("Tải lại", "OutlineBtn", self.reload_portal, icon_name="refresh-cw")
        self.btn_home = make_btn("Trang chính", "OutlineBtn", self.go_home, icon_name="home")
        self.btn_ext = make_btn("Mở trình duyệt", "OutlineBtn", self._open_external, icon_name="external-link")

        self.lbl_url = QLabel("HCMUE Portal — Đầy đủ tính năng hệ thống")
        self.lbl_url.setStyleSheet("color: #64748B; font-size: 12px; padding: 0 8px;")

        for b in (self.btn_back, self.btn_fwd, self.btn_reload, self.btn_home, self.btn_ext):
            b.setFocusPolicy(Qt.FocusPolicy.NoFocus)

        bl.addWidget(self.btn_back)
        bl.addWidget(self.btn_fwd)
        bl.addWidget(self.btn_reload)
        bl.addWidget(self.btn_home)
        bl.addWidget(self.lbl_url, 1)
        bl.addWidget(self.btn_ext)
        lay.addWidget(bar)

        self.progress = QProgressBar()
        self.progress.setFixedHeight(3)
        self.progress.setTextVisible(False)
        self.progress.setRange(0, 100)
        self.progress.setStyleSheet(
            "QProgressBar { border: none; background: transparent; }"
            "QProgressBar::chunk { background: #0284C7; }"
        )
        self.progress.hide()
        lay.addWidget(self.progress)

        if not HAS_WEBENGINE:
            fallback = QLabel(
                "Trình duyệt nhúng (PyQt6-WebEngine) chưa khả dụng trên máy này.\n"
                "Nhấn 'Mở trình duyệt' ở góc trên phải để truy cập Cổng Web."
            )
            fallback.setAlignment(Qt.AlignmentFlag.AlignCenter)
            fallback.setStyleSheet("color: #475569; font-size: 13px; padding: 32px;")
            lay.addWidget(fallback, 1)
            return

        self.view = QWebEngineView(self)
        settings = self.view.settings()
        settings.setAttribute(QWebEngineSettings.WebAttribute.JavascriptEnabled, True)
        settings.setAttribute(QWebEngineSettings.WebAttribute.LocalStorageEnabled, True)
        settings.setAttribute(QWebEngineSettings.WebAttribute.ScrollAnimatorEnabled, True)

        profile = self.view.page().profile()
        profile.downloadRequested.connect(self._on_download_requested)

        self.view.loadStarted.connect(self._on_load_started)
        self.view.loadProgress.connect(self._on_load_progress)
        self.view.loadFinished.connect(self._on_load_finished)
        self.view.urlChanged.connect(self._on_url_changed)
        lay.addWidget(self.view, 1)

    def sync_cookies(self) -> None:
        if not HAS_WEBENGINE or self.view is None:
            return
        try:
            store = self.view.page().profile().cookieStore()
            parsed = urlparse(self.api.server_url)
            default_host = parsed.hostname or "tinhnguyen.tmkhiem.id.vn"
            base_url = QUrl(self.api.server_url)
            for (name, domain, path), (val, secure) in self.api.get_cookies_snapshot().items():
                cookie = QNetworkCookie(QByteArray(name.encode("utf-8")), QByteArray(val.encode("utf-8")))
                cookie.setDomain(domain or default_host)
                cookie.setPath(path or "/")
                cookie.setSecure(bool(secure))
                store.setCookie(cookie, base_url)
        except Exception:
            pass

    def ensure_loaded(self) -> None:
        if self._loaded_once or not HAS_WEBENGINE or self.view is None:
            return
        self._loaded_once = True
        self.sync_cookies()
        self.view.setUrl(QUrl(self._initial_url()))

    def go_home(self) -> None:
        if not HAS_WEBENGINE or self.view is None:
            return
        self.sync_cookies()
        self.view.setUrl(QUrl(self._initial_url()))

    def reload_portal(self) -> None:
        if not HAS_WEBENGINE or self.view is None:
            return
        self.sync_cookies()
        self.view.reload()

    def _go_back(self) -> None:
        if self.view is not None and self.view.history().canGoBack():
            self.view.back()

    def _go_forward(self) -> None:
        if self.view is not None and self.view.history().canGoForward():
            self.view.forward()

    def _open_external(self) -> None:
        url = self.view.url().toString() if (self.view is not None and not self.view.url().isEmpty()) else self._initial_url()
        webbrowser.open(url)

    def _on_load_started(self) -> None:
        self.progress.setValue(10)
        self.progress.show()

    def _on_load_progress(self, pct: int) -> None:
        self.progress.setValue(max(10, min(100, pct)))

    def _on_load_finished(self, _ok: bool) -> None:
        self.progress.hide()

    def _on_url_changed(self, url: QUrl) -> None:
        text = url.toString()
        if text:
            self.lbl_url.setText(text)

    def _on_download_requested(self, download) -> None:
        try:
            suggested = download.downloadFileName() or "download"
            dest, _ = QFileDialog.getSaveFileName(
                self,
                "Lưu tệp tải xuống",
                os.path.join(os.path.expanduser("~"), "Downloads", suggested),
            )
            if not dest:
                download.cancel()
                return
            download.setDownloadDirectory(os.path.dirname(dest))
            download.setDownloadFileName(os.path.basename(dest))
            download.accept()
            show_toast(self, f"Đang tải xuống: {os.path.basename(dest)}", "info")
        except Exception:
            try:
                download.cancel()
            except Exception:
                pass

    def cleanup(self) -> None:
        if self.view is not None:
            try:
                self.view.stop()
                self.view.setUrl(QUrl("about:blank"))
            except Exception:
                pass
