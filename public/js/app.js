const form = document.getElementById('download-form');
const urlInput = document.getElementById('url-input');
const submitBtn = document.getElementById('submit-btn');
const sampleBtn = document.getElementById('sample-btn');
const statusMsg = document.getElementById('status-msg');
const resultCard = document.getElementById('result-card');
const resultVideo = document.getElementById('result-video');
const resultTitle = document.getElementById('result-title');
const resultAuthor = document.getElementById('result-author');
const resultDuration = document.getElementById('result-duration');
const resultMode = document.getElementById('result-mode');
const formatsList = document.getElementById('formats-list');

function setStatus(message, type = '') {
  statusMsg.textContent = message;
  statusMsg.className = 'status-msg';
  if (type) {
    statusMsg.classList.add(`status-msg--${type}`);
  }
}

function renderResult(data) {
  resultTitle.textContent = data.title;
  resultAuthor.textContent = data.author;
  resultDuration.textContent = `Duración: ${data.duration}`;
  resultMode.textContent = (data.mode || 'LIVE').toUpperCase();

  resultVideo.poster = data.thumbnail || '/images/og-banner.png';
  resultVideo.src = data.previewUrl || '';

  formatsList.innerHTML = '';

  const fragment = document.createDocumentFragment();

  data.formats.forEach((fmt) => {
    const link = document.createElement('a');
    link.href = fmt.downloadUrl;
    link.className = 'btn btn--download';

    const labelSpan = document.createElement('span');
    labelSpan.textContent = fmt.label;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'format-meta';
    metaSpan.textContent = `${fmt.ext.toUpperCase()} • ${fmt.quality}`;

    link.appendChild(labelSpan);
    link.appendChild(metaSpan);
    fragment.appendChild(link);
  });

  formatsList.appendChild(fragment);
  resultCard.classList.remove('hidden');
}

sampleBtn.addEventListener('click', () => {
  urlInput.value = 'https://www.tiktok.com/@ejemplo/video/7400000000000000001';
  setStatus('Enlace de ejemplo listo. Presiona "Buscar video".', 'info');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();

  if (!url) {
    setStatus('Por favor pega un enlace de TikTok.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Buscando...';
  setStatus('Validando enlace y consultando opciones...', 'info');
  resultCard.classList.add('hidden');
  resultVideo.pause();
  resultVideo.removeAttribute('src');

  try {
    const response = await fetch('/api/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });

    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      setStatus(payload.error || 'No se pudo procesar el enlace.', 'error');
      return;
    }

    setStatus('Enlace listo. Mira la vista previa o elige el formato para descargar.', 'info');
    renderResult(payload.data);
  } catch {
    setStatus('Error de conexión con el servidor local.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Buscar video';
  }
});