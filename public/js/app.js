(() => {
  const form = document.querySelector("form");
  const input =
    document.querySelector('input[type="url"], input[name="url"], #urlInput') ||
    document.querySelector("input");
  const submitBtn =
    document.querySelector('button[type="submit"], #searchBtn') ||
    form?.querySelector("button");
  const exampleBtn = document.querySelector("#exampleBtn, [data-example]");
  const statusEl = document.querySelector("#statusMessage, .status-message");
  const resultCard = document.querySelector("#resultCard, .result-card, .preview-card");

  const badgeEl = document.querySelector("#modeBadge, .badge-respaldo, .mode-badge");
  const titleEl = document.querySelector("#videoTitle, .video-title");
  const authorEl = document.querySelector("#videoAuthor, .video-author");
  const durationEl = document.querySelector("#videoDuration, .video-duration");
  const noteEl = document.querySelector("#modeNote, .mode-note");
  const videoEl = document.querySelector("#previewVideo, video");
  const posterEl = document.querySelector("#previewPoster, .preview-poster");
  const formatsListEl = document.querySelector("#formatsList, .formats-list");

  const SAMPLE_BLOCKLIST = [
    "forbiggerblazes.mp4",
    "commondatastorage.googleapis.com/gtv-videos-bucket/sample/"
  ];

  const DEFAULT_EXAMPLE_URL =
    "https://www.tiktok.com/@elcartografo_es/video/7715155048388414742?is_from_webapp=1&sender_device=pc";

  function setStatus(msg, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.toggle("is-error", isError);
  }

  function isBlockedSampleUrl(url = "") {
    const normalized = String(url).trim().toLowerCase();
    if (!normalized) return true;
    return SAMPLE_BLOCKLIST.some((blocked) => normalized.includes(blocked));
  }

  function clearVideoPlayer() {
    if (!videoEl) return;
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.load();
    videoEl.style.display = "none";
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
      resultCard.style.display = "";
    }

    if (badgeEl) {
      badgeEl.textContent = isFallback ? "RESPALDO" : "LISTO";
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
      noteEl.textContent =
        data?.note ||
        (isFallback
          ? "No se pudo consultar el servicio de TikTok desde el servidor."
          : "");
      noteEl.hidden = !noteEl.textContent;
    }

    if (canPlayPreview && videoEl) {
      if (posterEl) posterEl.style.display = "none";
      videoEl.style.display = "";
      if (data?.thumbnail) {
        videoEl.poster = data.thumbnail;
      } else {
        videoEl.removeAttribute("poster");
      }
      videoEl.src = candidateUrl;
      videoEl.load();
    } else {
      clearVideoPlayer();
      if (posterEl) {
        posterEl.style.display = "";
      }
    }

    if (formatsListEl && Array.isArray(data?.formats)) {
      formatsListEl.innerHTML = "";
      data.formats.forEach((fmt) => {
        const item = document.createElement("a");
        item.className = "format-item";
        item.href = fmt.downloadUrl || "#";
        item.setAttribute("download", "");
        item.rel = "noopener noreferrer";

        const labelSpan = document.createElement("span");
        labelSpan.textContent = fmt.label || fmt.id || "Descargar";

        const metaSpan = document.createElement("span");
        const ext = fmt.ext ? fmt.ext.toUpperCase() : "";
        metaSpan.textContent = [ext, fmt.quality].filter(Boolean).join(" • ");

        item.append(labelSpan, metaSpan);
        formatsListEl.appendChild(item);
      });
    }

    if (isFallback) {
      setStatus(
        "TikTok bloqueó o limitó la extracción desde el servidor; la vista previa de muestra está desactivada.",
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
      return;
    }

    clearVideoPlayer();
    if (submitBtn) submitBtn.disabled = true;
    setStatus("Consultando enlace de TikTok...");

    try {
      const res = await fetch("/api/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      });

      const payload = await res.json();
      if (!res.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error || "No se pudo obtener la información del video.");
      }

      renderPreview(payload.data);
    } catch (err) {
      clearVideoPlayer();
      setStatus(err.message || "Error al consultar el enlace.", true);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    handleSearch(input?.value);
  });

  if (!form && submitBtn) {
    submitBtn.addEventListener("click", (e) => {
      e.preventDefault();
      handleSearch(input?.value);
    });
  }

  exampleBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    if (input) input.value = DEFAULT_EXAMPLE_URL;
    handleSearch(DEFAULT_EXAMPLE_URL);
  });
})();