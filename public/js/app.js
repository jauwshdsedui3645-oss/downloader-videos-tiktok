(() => {
  const form = document.querySelector("#searchForm, form");
  const input = document.querySelector("#urlInput, input[type='url'], input[name='url']");
  const submitBtn = document.querySelector("#searchBtn, button[type='submit']");
  const exampleBtn = document.querySelector("#exampleBtn");
  const statusEl = document.querySelector("#statusMessage");
  const resultCard = document.querySelector("#resultCard");

  const badgeEl = document.querySelector("#modeBadge");
  const titleEl = document.querySelector("#videoTitle");
  const authorEl = document.querySelector("#videoAuthor");
  const durationEl = document.querySelector("#videoDuration");
  const noteEl = document.querySelector("#modeNote");
  const videoEl = document.querySelector("#previewVideo");
  const fallbackBoxEl = document.querySelector("#previewFallbackBox");
  const fallbackTextEl = document.querySelector("#previewFallbackText");
  const formatsListEl = document.querySelector("#formatsList");

  const SAMPLE_BLOCKLIST = [
    "forbiggerblazes.mp4",
    "commondatastorage.googleapis.com/gtv-videos-bucket/sample/"
  ];

  const DEFAULT_EXAMPLE_URL =
    "https://www.tiktok.com/@elcartografo_es/video/7715155048388414742?is_from_webapp=1&sender_device=pc";

  function setStatus(message, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.toggle("is-error", Boolean(isError));
  }

  function isBlockedSampleUrl(url = "") {
    const normalized = String(url).trim().toLowerCase();
    if (!normalized) return true;
    return SAMPLE_BLOCKLIST.some((blocked) => normalized.includes(blocked));
  }

  function resetVideoPlayer(showFallbackMessage = "") {
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute("src");
      videoEl.removeAttribute("poster");
      videoEl.load();
      videoEl.hidden = true;
    }

    if (fallbackBoxEl) {
      if (fallbackTextEl && showFallbackMessage) {
        fallbackTextEl.textContent = showFallbackMessage;
      }
      fallbackBoxEl.hidden = !showFallbackMessage;
    }
  }

  function renderFormats(formats = []) {
    if (!formatsListEl) return;
    formatsListEl.innerHTML = "";

    if (!Array.isArray(formats) || formats.length === 0) return;

    formats.forEach((fmt) => {
      const link = document.createElement("a");
      link.className = "format-item";
      link.href = fmt?.downloadUrl || "#";
      link.setAttribute("download", "");
      link.rel = "noopener noreferrer";

      const labelSpan = document.createElement("span");
      labelSpan.textContent = fmt?.label || fmt?.id || "Descargar";

      const metaSpan = document.createElement("span");
      const ext = fmt?.ext ? String(fmt.ext).toUpperCase() : "";
      metaSpan.textContent = [ext, fmt?.quality].filter(Boolean).join(" • ");

      link.append(labelSpan, metaSpan);
      formatsListEl.appendChild(link);
    });
  }

  function renderPreview(data) {
    const isFallback = data?.mode === "respaldo";
    const candidateUrl =
      data?.previewUrl ||
      data?.streams?.hd_no_watermark ||
      data?.streams?.standard ||
      "";
    const canPlayPreview = !isFallback && !isBlockedSampleUrl(candidateUrl);

    if (resultCard) {
      resultCard.hidden = false;
    }

    if (badgeEl) {
      badgeEl.textContent = isFallback ? "RESPALDO" : "LISTO";
      badgeEl.classList.toggle("is-fallback", isFallback);
      badgeEl.hidden = false;
    }

    if (titleEl) {
      titleEl.textContent = data?.title || `Clip de TikTok (${data?.id || ""})`;
    }

    if (authorEl) {
      authorEl.textContent = data?.author || "";
    }

    if (durationEl) {
      durationEl.textContent = data?.duration ? `Duración: ${data.duration}` : "";
    }

    if (noteEl) {
      const noteText =
        data?.note ||
        (isFallback ? "No se pudo consultar el servicio de TikTok." : "");
      noteEl.textContent = noteText;
      noteEl.hidden = !noteText;
    }

    if (canPlayPreview && videoEl) {
      if (fallbackBoxEl) fallbackBoxEl.hidden = true;
      videoEl.hidden = false;
      if (data?.thumbnail && !isBlockedSampleUrl(data.thumbnail)) {
        videoEl.poster = data.thumbnail;
      } else {
        videoEl.removeAttribute("poster");
      }
      videoEl.src = candidateUrl;
      videoEl.load();
    } else {
      resetVideoPlayer(
        isFallback
          ? "Vista previa bloqueada en modo respaldo para evitar errores de carga."
          : "No hay vista previa de video disponible para este enlace."
      );
    }

    renderFormats(data?.formats);

    if (isFallback) {
      setStatus(
        "El servidor respondió en modo respaldo; la vista previa de muestra está desactivada.",
        true
      );
    } else {
      setStatus("Enlace listo. Mira la vista previa o elige el formato para descargar.");
    }
  }

  async function handleSearch(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url) {
      setStatus("Pega primero un enlace válido de TikTok.", true);
      input?.focus();
      return;
    }

    resetVideoPlayer("");
    if (submitBtn) submitBtn.disabled = true;
    setStatus("Buscando información del video...");

    try {
      const response = await fetch("/api/info", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ url })
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok || !payload?.data) {
        throw new Error(
          payload?.error || "No se pudo consultar la información del enlace."
        );
      }

      renderPreview(payload.data);
    } catch (error) {
      resetVideoPlayer("");
      setStatus(
        error?.message || "Ocurrió un error al consultar el enlace.",
        true
      );
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    handleSearch(input?.value);
  });

  submitBtn?.addEventListener("click", (event) => {
    if (!form) {
      event.preventDefault();
      handleSearch(input?.value);
    }
  });

  exampleBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    if (input) {
      input.value = DEFAULT_EXAMPLE_URL;
    }
    handleSearch(DEFAULT_EXAMPLE_URL);
  });
})();