(() => {
	// 单例模式：检查是否已经初始化过
	if (window.mermaidInitialized) {
		// 如果已经初始化过，只确保 renderMermaidDiagrams 函数可用
		if (typeof window.renderMermaidDiagrams !== "function") {
			window.renderMermaidDiagrams = renderMermaidDiagrams;
		}
		return;
	}

	window.mermaidInitialized = true;

	// 记录当前主题状态，避免不必要的重新渲染
	let currentTheme = null;
	let isRendering = false; // 防止并发渲染
	let pendingRenderOptions = null;
	let retryCount = 0;
	const MAX_RETRIES = 3;
	const RETRY_DELAY = 1000; // 1秒
	const MERMAID_SECURITY_LEVEL = "strict";
	let fullscreenSession = null;

	function getCurrentTheme() {
		const isDark = document.documentElement.classList.contains("dark");
		return isDark ? "dark" : "default";
	}

	// 检查主题是否真的发生了变化
	function hasThemeChanged() {
		const newTheme = getCurrentTheme();

		if (currentTheme !== newTheme) {
			currentTheme = newTheme;
			return true;
		}
		return false;
	}

	// 等待 Mermaid 库加载完成
	function waitForMermaid(timeout = 10000) {
		return new Promise((resolve, reject) => {
			const startTime = Date.now();

			function check() {
				if (
					window.mermaid &&
					typeof window.mermaid.initialize === "function"
				) {
					resolve(window.mermaid);
				} else if (Date.now() - startTime > timeout) {
					reject(
						new Error(
							"Mermaid library failed to load within timeout",
						),
					);
				} else {
					setTimeout(check, 100);
				}
			}

			check();
		});
	}

	// 设置 MutationObserver 监听 html 元素的 class 属性变化
	function setupMutationObserver() {
		const observer = new MutationObserver((mutations) => {
			mutations.forEach((mutation) => {
				if (
					mutation.type === "attributes" &&
					mutation.attributeName === "class"
				) {
					// 检查是否是 dark 类的变化
					const target = mutation.target;
					const wasDark = mutation.oldValue
						? mutation.oldValue.includes("dark")
						: false;
					const isDark = target.classList.contains("dark");

					if (wasDark !== isDark) {
						closeMermaidFullscreen();
						if (hasThemeChanged()) {
							// 延迟渲染，避免主题切换时的闪烁
							setTimeout(
								() =>
									renderMermaidDiagrams({
										rerenderRendered: true,
									}),
								150,
							);
						}
					}
				}
			});
		});

		// 开始观察 html 元素的 class 属性变化
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class"],
			attributeOldValue: true,
		});
	}

	function readSvgLength(value) {
		if (!value) return null;
		const parsed = Number.parseFloat(String(value));
		return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
	}

	function readSvgViewBox(svgElement) {
		const viewBox = svgElement.getAttribute("viewBox");
		if (!viewBox) return null;
		const parts = viewBox
			.trim()
			.split(/[\s,]+/)
			.map((part) => Number.parseFloat(part));
		if (
			parts.length !== 4 ||
			parts.some((part) => !Number.isFinite(part))
		) {
			return null;
		}
		const [, , width, height] = parts;
		return width > 0 && height > 0 ? { width, height } : null;
	}

	function applyNaturalSvgSize(element, svgElement) {
		const viewBoxSize = readSvgViewBox(svgElement);
		const width =
			viewBoxSize?.width ??
			readSvgLength(svgElement.getAttribute("width"));
		const height =
			viewBoxSize?.height ??
			readSvgLength(svgElement.getAttribute("height"));

		svgElement.removeAttribute("width");
		svgElement.removeAttribute("height");
		svgElement.style.width = "";
		svgElement.style.height = "";
		svgElement.style.maxWidth = "";
		svgElement.style.minHeight = "";

		if (width && height) {
			element.style.setProperty("--mermaid-natural-width", `${width}px`);
			element.style.setProperty(
				"--mermaid-natural-height",
				`${height}px`,
			);
			element.style.setProperty(
				"--mermaid-aspect-ratio",
				`${width} / ${height}`,
			);
		} else {
			element.style.removeProperty("--mermaid-natural-width");
			element.style.removeProperty("--mermaid-natural-height");
			element.style.removeProperty("--mermaid-aspect-ratio");
		}
	}

	async function copyTextToClipboard(text) {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return;
		}

		const textArea = document.createElement("textarea");
		textArea.value = text;
		textArea.setAttribute("readonly", "");
		textArea.style.position = "fixed";
		textArea.style.left = "-999999px";
		textArea.style.top = "-999999px";
		document.body.appendChild(textArea);
		textArea.select();

		try {
			const copied = document.execCommand("copy");
			if (!copied) {
				throw new Error("copy command failed");
			}
		} finally {
			textArea.remove();
		}
	}

	function createMermaidErrorElement(message, code) {
		const container = document.createElement("div");
		container.className = "mermaid-error";
		container.setAttribute("role", "alert");

		const title = document.createElement("p");
		title.className = "mermaid-error__title";
		title.textContent = "Mermaid 图表渲染失败";
		container.appendChild(title);

		const description = document.createElement("p");
		description.className = "mermaid-error__description";
		description.textContent = message;
		container.appendChild(description);

		const actions = document.createElement("div");
		actions.className = "mermaid-error__actions";

		const retryButton = document.createElement("button");
		retryButton.type = "button";
		retryButton.className = "mermaid-error__button";
		retryButton.textContent = "重新加载页面";
		retryButton.addEventListener("click", () => {
			window.location.reload();
		});
		actions.appendChild(retryButton);

		if (code) {
			const copyButton = document.createElement("button");
			copyButton.type = "button";
			copyButton.className = "mermaid-error__button";
			copyButton.dataset.copyState = "idle";
			copyButton.textContent = "复制 Mermaid 源码";
			copyButton.addEventListener("click", async () => {
				try {
					await copyTextToClipboard(code);
					copyButton.dataset.copyState = "success";
					copyButton.textContent = "已复制";
				} catch (error) {
					console.warn("Failed to copy Mermaid source:", error);
					copyButton.dataset.copyState = "error";
					copyButton.textContent = "复制失败";
				}
			});
			actions.appendChild(copyButton);
		}

		container.appendChild(actions);

		if (code) {
			const details = document.createElement("details");
			details.className = "mermaid-error__source";

			const summary = document.createElement("summary");
			summary.textContent = "查看 Mermaid 源码";
			details.appendChild(summary);

			const pre = document.createElement("pre");
			const sourceCode = document.createElement("code");
			sourceCode.textContent = code;
			pre.appendChild(sourceCode);
			details.appendChild(pre);

			container.appendChild(details);
		}

		return container;
	}

	function showMermaidRuntimeError(message) {
		document
			.querySelectorAll(".mermaid[data-mermaid-code]")
			.forEach((element) => {
				const code = element.getAttribute("data-mermaid-code") || "";
				element.dataset.mermaidState = "error";
				element.innerHTML = "";
				element.appendChild(createMermaidErrorElement(message, code));
			});
	}

	function closeMermaidFullscreen() {
		if (!fullscreenSession) return;

		const session = fullscreenSession;
		fullscreenSession = null;
		session.eventController.abort();
		session.overlay.remove();
		document.body.classList.remove("mermaid-fullscreen-open");
		if (session.previousFocus?.isConnected) {
			session.previousFocus.focus({ preventScroll: true });
		}
	}

	function openMermaidFullscreen(svgElement, trigger) {
		closeMermaidFullscreen();

		const eventController = new AbortController();
		const { signal } = eventController;
		const overlay = document.createElement("div");
		overlay.className = "mermaid-fullscreen-overlay";
		overlay.setAttribute("role", "dialog");
		overlay.setAttribute("aria-modal", "true");
		overlay.setAttribute("aria-label", "全屏 Mermaid 图表");

		const stage = document.createElement("div");
		stage.className = "mermaid-fullscreen-stage";
		const viewport = document.createElement("div");
		viewport.className = "mermaid-fullscreen-viewport";
		const clonedSvg = svgElement.cloneNode(true);
		clonedSvg.removeAttribute("width");
		clonedSvg.removeAttribute("height");
		clonedSvg.style.width = "100%";
		clonedSvg.style.height = "100%";
		clonedSvg.style.maxWidth = "100%";
		clonedSvg.style.maxHeight = "100%";
		clonedSvg.style.minHeight = "0";
		viewport.appendChild(clonedSvg);
		stage.appendChild(viewport);
		attachZoomControls(viewport, clonedSvg, {
			allowFullscreen: false,
			allowClose: true,
			wheelZoom: true,
		});
		overlay.appendChild(stage);
		overlay.addEventListener(
			"click",
			(event) => {
				if (event.target === overlay) closeMermaidFullscreen();
			},
			{ signal },
		);
		document.addEventListener(
			"keydown",
			(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					closeMermaidFullscreen();
					return;
				}
				if (event.key !== "Tab") return;
				const focusable = Array.from(
					overlay.querySelectorAll("button:not([disabled])"),
				);
				const first = focusable[0];
				const last = focusable[focusable.length - 1];
				if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
			},
			{ signal },
		);

		fullscreenSession = {
			overlay,
			eventController,
			previousFocus: trigger,
		};
		document.body.appendChild(overlay);
		document.body.classList.add("mermaid-fullscreen-open");
		stage
			.querySelector('[data-action="close"]')
			?.focus({ preventScroll: true });
	}

	// 缩放平移
	function attachZoomControls(
		element,
		svgElement,
		{ allowFullscreen = true, allowClose = false, wheelZoom = false } = {},
	) {
		if (element.__zoomAttached) return;
		element.__zoomAttached = true;

		const wrapper = document.createElement("div");
		wrapper.className = "mermaid-zoom-wrapper";

		const svgParent = svgElement.parentNode;
		wrapper.appendChild(svgElement);
		svgParent.appendChild(wrapper);

		let scale = 1;
		let tx = 0;
		let ty = 0;
		const MIN_SCALE = 0.2;
		const MAX_SCALE = 6;
		const MAX_WHEEL_DELTA_PIXELS = 120;
		const WHEEL_ZOOM_SENSITIVITY = 0.0005;

		function applyTransform() {
			wrapper.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
		}

		function resetView() {
			scale = 1;
			tx = 0;
			ty = 0;
			applyTransform();
		}

		function setScale(nextScale, clientPoint) {
			const boundedScale = Math.min(
				MAX_SCALE,
				Math.max(MIN_SCALE, nextScale),
			);
			if (boundedScale === scale) return;

			const rect = element.getBoundingClientRect();
			const anchorX = clientPoint
				? clientPoint.clientX - rect.left
				: rect.width / 2;
			const anchorY = clientPoint
				? clientPoint.clientY - rect.top
				: rect.height / 2;
			const diagramX = (anchorX - tx) / scale;
			const diagramY = (anchorY - ty) / scale;

			scale = +boundedScale.toFixed(4);
			tx = anchorX - diagramX * scale;
			ty = anchorY - diagramY * scale;
			applyTransform();
		}

		const controls = document.createElement("div");
		controls.className = "mermaid-zoom-controls";
		controls.setAttribute("role", "toolbar");
		controls.setAttribute("aria-label", "图表缩放操作");
		controls.innerHTML = `
			<button type="button" class="mermaid-zoom-button h-9 w-9 active:scale-90" data-action="zoom-in" title="放大图表" aria-label="放大图表">+</button>
			<button type="button" class="mermaid-zoom-button h-9 w-9 active:scale-90" data-action="zoom-out" title="缩小图表" aria-label="缩小图表">−</button>
			<button type="button" class="mermaid-zoom-button h-9 w-9 active:scale-90" data-action="reset" title="重置图表视图" aria-label="重置图表视图">⤾</button>
			${allowFullscreen ? '<button type="button" class="mermaid-zoom-button h-9 w-9 active:scale-90" data-action="fullscreen" title="全屏查看图表" aria-label="全屏查看图表">⛶</button>' : ""}
			${allowClose ? '<button type="button" class="mermaid-zoom-button h-9 w-9 active:scale-90 mermaid-fullscreen-close" data-action="close" title="关闭全屏图表" aria-label="关闭全屏图表">×</button>' : ""}
		`;
		const controlsHost =
			element.closest(".mermaid-fullscreen-stage") ||
			element.closest(".mermaid-wrapper") ||
			element;
		controlsHost.prepend(controls);

		controls.addEventListener("click", (ev) => {
			const action =
				ev.target.getAttribute && ev.target.getAttribute("data-action");
			if (!action) return;

			switch (action) {
				case "zoom-in":
					setScale(scale * 1.2);
					break;
				case "zoom-out":
					setScale(scale / 1.2);
					break;
				case "reset":
					resetView();
					break;
				case "fullscreen":
					openMermaidFullscreen(svgElement, ev.target);
					break;
				case "close":
					closeMermaidFullscreen();
					break;
			}
		});

		let isPanning = false;
		let startX = 0;
		let startY = 0;
		let startTx = 0;
		let startTy = 0;

		wrapper.addEventListener("pointerdown", (ev) => {
			if (
				!ev.isPrimary ||
				(ev.pointerType === "mouse" && ev.button !== 0)
			) {
				return;
			}
			ev.preventDefault();
			isPanning = true;
			wrapper.classList.add("is-panning");
			wrapper.setPointerCapture(ev.pointerId);
			startX = ev.clientX;
			startY = ev.clientY;
			startTx = tx;
			startTy = ty;
		});

		wrapper.addEventListener("pointermove", (ev) => {
			if (!isPanning) return;
			const dx = ev.clientX - startX;
			const dy = ev.clientY - startY;
			tx = startTx + dx;
			ty = startTy + dy;
			applyTransform();
		});

		const stopPanning = (ev) => {
			if (!isPanning) return;
			isPanning = false;
			wrapper.classList.remove("is-panning");
			if (wrapper.hasPointerCapture(ev.pointerId)) {
				wrapper.releasePointerCapture(ev.pointerId);
			}
		};

		wrapper.addEventListener("pointerup", stopPanning);
		wrapper.addEventListener("pointercancel", stopPanning);
		wrapper.addEventListener("lostpointercapture", () => {
			isPanning = false;
			wrapper.classList.remove("is-panning");
		});

		// 正文图表只响应 Alt+滚轮；全屏副本允许普通滚轮缩放。
		wrapper.addEventListener(
			"wheel",
			(ev) => {
				if (!wheelZoom && !ev.altKey) return;
				ev.preventDefault();
				const deltaMultiplier =
					ev.deltaMode === WheelEvent.DOM_DELTA_LINE
						? 16
						: ev.deltaMode === WheelEvent.DOM_DELTA_PAGE
							? element.clientHeight
							: 1;
				const deltaPixels = Math.max(
					-MAX_WHEEL_DELTA_PIXELS,
					Math.min(
						MAX_WHEEL_DELTA_PIXELS,
						ev.deltaY * deltaMultiplier,
					),
				);
				const zoomFactor = Math.exp(
					-deltaPixels * WHEEL_ZOOM_SENSITIVITY,
				);
				setScale(scale * zoomFactor, ev);
			},
			{ passive: false },
		);

		// 双击重置
		wrapper.addEventListener("dblclick", () => {
			resetView();
		});
		applyTransform();
	}

	// 设置其他事件监听器
	function setupEventListeners() {
		// 监听页面切换
		document.addEventListener("astro:page-load", () => {
			// 重新初始化主题状态
			retryCount = 0; // 重置重试计数
			currentTheme = getCurrentTheme();
			setTimeout(() => renderMermaidDiagrams(), 100);
		});
		document.addEventListener("astro:before-swap", closeMermaidFullscreen);

		// 监听页面可见性变化，仅补渲染尚未成功的图表。
		document.addEventListener("visibilitychange", () => {
			if (!document.hidden) {
				setTimeout(() => renderMermaidDiagrams(), 200);
			}
		});
	}

	async function initializeMermaid() {
		try {
			await waitForMermaid();

			// 初始化 Mermaid 配置
			window.mermaid.initialize({
				startOnLoad: false,
				theme: "default",
				themeVariables: {
					fontFamily: "inherit",
					fontSize: "16px",
				},
				securityLevel: MERMAID_SECURITY_LEVEL,
				// 添加错误处理配置
				errorLevel: "warn",
				logLevel: "error",
			});

			// 渲染所有 Mermaid 图表
			await renderMermaidDiagrams();
		} catch (error) {
			console.error("Failed to initialize Mermaid:", error);
			// 如果初始化失败，尝试重新加载
			if (retryCount < MAX_RETRIES) {
				retryCount++;
				setTimeout(() => initializeMermaid(), RETRY_DELAY * retryCount);
			}
		}
	}

	function configureMermaidTheme(theme) {
		const isDark = theme === "dark";

		// 更新 Mermaid 主题（只需要更新一次）
		window.mermaid.initialize({
			startOnLoad: false,
			theme: theme,
			themeVariables: {
				fontFamily: "inherit",
				fontSize: "16px",
				// 强制应用主题变量
				primaryColor: isDark ? "#ffffff" : "#000000",
				primaryTextColor: isDark ? "#ffffff" : "#000000",
				primaryBorderColor: isDark ? "#ffffff" : "#000000",
				lineColor: isDark ? "#ffffff" : "#000000",
				secondaryColor: isDark ? "#333333" : "#f0f0f0",
				tertiaryColor: isDark ? "#555555" : "#e0e0e0",
			},
			securityLevel: MERMAID_SECURITY_LEVEL,
			errorLevel: "warn",
			logLevel: "error",
		});
	}

	function shouldRenderMermaidElement(element, theme, options) {
		const state = element.dataset.mermaidState;
		if (!state || state === "pending" || state === "error") {
			return true;
		}
		if (state === "rendering") {
			return false;
		}
		return (
			options.rerenderRendered === true &&
			state === "rendered" &&
			element.dataset.mermaidTheme !== theme
		);
	}

	function getRenderId(element, fallbackIndex, attempt) {
		const wrapper = element.closest(".mermaid-wrapper");
		const baseId = wrapper?.id || `mermaid-diagram-${fallbackIndex}`;
		return `${baseId}-svg-${attempt}`;
	}

	function applySvgTheme(svgElement, theme) {
		if (theme === "dark") {
			svgElement.style.filter = "brightness(0.9) contrast(1.1)";
		} else {
			svgElement.style.filter = "none";
		}
	}

	function enhanceExistingMermaidElement(element, theme, options) {
		const shouldDeferToRerender =
			options.rerenderRendered === true &&
			element.dataset.mermaidTheme !== theme;
		if (shouldDeferToRerender) {
			return false;
		}

		const svgElement = element.querySelector("svg");
		if (!svgElement) {
			return false;
		}

		applyNaturalSvgSize(element, svgElement);
		applySvgTheme(svgElement, theme);
		attachZoomControls(element, svgElement);
		element.dataset.mermaidState = "rendered";
		element.dataset.mermaidTheme = theme;
		return true;
	}

	async function renderMermaidDiagrams(options = {}) {
		// 防止并发渲染
		if (isRendering) {
			pendingRenderOptions = {
				...pendingRenderOptions,
				...options,
				rerenderRendered:
					pendingRenderOptions?.rerenderRendered ||
					options.rerenderRendered,
			};
			return;
		}

		// 检查 Mermaid 是否可用
		if (!window.mermaid || typeof window.mermaid.render !== "function") {
			console.warn("Mermaid not available, skipping render");
			return;
		}

		isRendering = true;

		try {
			const mermaidElements = document.querySelectorAll(
				".mermaid[data-mermaid-code]",
			);

			if (mermaidElements.length === 0) {
				isRendering = false;
				return;
			}

			const theme = getCurrentTheme();
			const isDark = theme === "dark";
			Array.from(mermaidElements).forEach((element) => {
				if (element.dataset.mermaidState === "rendered") {
					enhanceExistingMermaidElement(element, theme, options);
				}
			});
			const elementsToRender = Array.from(mermaidElements).filter(
				(element) =>
					shouldRenderMermaidElement(element, theme, options),
			);

			if (elementsToRender.length === 0) {
				isRendering = false;
				return;
			}

			// 延迟检测主题，确保 DOM 已经更新
			await new Promise((resolve) => setTimeout(resolve, 100));
			configureMermaidTheme(theme);

			// 批量渲染所有图表，添加重试机制
			const renderPromises = elementsToRender.map(
				async (element, index) => {
					let attempts = 0;
					const maxAttempts = 3;
					const code = element.getAttribute("data-mermaid-code");

					while (attempts < maxAttempts) {
						try {
							if (!code) {
								break;
							}

							// 显示加载状态
							element.dataset.mermaidState = "rendering";
							element.innerHTML =
								'<div class="mermaid-loading">正在渲染图表...</div>';

							// 渲染图表
							const { svg } = await window.mermaid.render(
								getRenderId(element, index, attempts),
								code,
							);

							const parser = new DOMParser();
							const doc = parser.parseFromString(
								svg,
								"image/svg+xml",
							);
							const svgElement = doc.documentElement;

							element.innerHTML = "";
							element.__zoomAttached = false;
							element.appendChild(svgElement);

							// 添加响应式支持
							const insertedSvg = element.querySelector("svg");
							if (insertedSvg) {
								applyNaturalSvgSize(element, insertedSvg);

								// 强制应用样式
								if (isDark) {
									applySvgTheme(svgElement, "dark");
								} else {
									applySvgTheme(svgElement, "default");
								}
								attachZoomControls(element, insertedSvg);
							}

							element.dataset.mermaidState = "rendered";
							element.dataset.mermaidTheme = theme;

							// 渲染成功，跳出重试循环
							break;
						} catch (error) {
							attempts++;
							console.warn(
								`Mermaid rendering attempt ${attempts} failed for element ${index}:`,
								error,
							);

							if (attempts >= maxAttempts) {
								console.error(
									`Failed to render Mermaid diagram after ${maxAttempts} attempts:`,
									error,
								);
								element.dataset.mermaidState = "error";
								element.dataset.mermaidTheme = theme;
								element.innerHTML = "";
								element.appendChild(
									createMermaidErrorElement(
										`已尝试 ${maxAttempts} 次仍无法渲染。请检查图表语法，或复制源码用于排查。`,
										code,
									),
								);
							} else {
								// 等待一段时间后重试
								await new Promise((resolve) =>
									setTimeout(resolve, 500 * attempts),
								);
							}
						}
					}
				},
			);

			// 等待所有渲染完成
			await Promise.all(renderPromises);
			retryCount = 0; // 重置重试计数
		} catch (error) {
			console.error("Error in renderMermaidDiagrams:", error);

			// 如果渲染失败，尝试重新渲染
			if (retryCount < MAX_RETRIES) {
				retryCount++;
				setTimeout(
					() => renderMermaidDiagrams(),
					RETRY_DELAY * retryCount,
				);
			}
		} finally {
			isRendering = false;
			if (pendingRenderOptions) {
				const nextOptions = pendingRenderOptions;
				pendingRenderOptions = null;
				setTimeout(() => renderMermaidDiagrams(nextOptions), 0);
			}
		}
	}

	// 初始化主题状态
	function initializeThemeState() {
		currentTheme = getCurrentTheme();
	}

	// 加载 Mermaid 库
	async function loadMermaid() {
		if (typeof window.mermaid !== "undefined") {
			return;
		}

		const runtimeUrl = window.__mermaidRuntimeUrl;
		if (!runtimeUrl) {
			throw new Error("Mermaid runtime URL is not configured");
		}

		await new Promise((resolve, reject) => {
			const script = document.createElement("script");
			script.src = runtimeUrl;
			script.async = true;
			script.onload = () => resolve();
			script.onerror = () =>
				reject(new Error("Failed to load local Mermaid runtime"));
			document.head.appendChild(script);
		});

		if (
			!window.mermaid ||
			typeof window.mermaid.initialize !== "function"
		) {
			throw new Error(
				"Local Mermaid runtime did not expose initialize()",
			);
		}
	}

	// 主初始化函数
	async function initialize() {
		try {
			// 设置监听器
			setupMutationObserver();
			setupEventListeners();

			// 初始化主题状态
			initializeThemeState();

			// 加载并初始化 Mermaid
			await loadMermaid();
			await initializeMermaid();

			// 将 renderMermaidDiagrams 暴露到全局作用域，以便在解密后调用
			window.renderMermaidDiagrams = renderMermaidDiagrams;
		} catch (error) {
			console.error("Failed to initialize Mermaid system:", error);
			showMermaidRuntimeError(
				"Mermaid 运行时加载失败。请重新加载页面，或复制源码用于排查。",
			);
		}
	}

	// 启动初始化
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", initialize);
	} else {
		initialize();
	}
})();
