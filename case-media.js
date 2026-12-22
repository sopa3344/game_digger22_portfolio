'use strict';

document.querySelectorAll('[data-youtube-id]').forEach(button => {
  button.addEventListener('click', () => {
    const id = button.dataset.youtubeId;
    if (!/^[\w-]{11}$/.test(id)) return;
    const frame = document.createElement('iframe');
    frame.src = 'https://www.youtube.com/embed/' + id + '?autoplay=1&rel=0';
    frame.title = button.dataset.videoTitle || '프로젝트 시연 영상';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allowFullscreen = true;
    button.replaceWith(frame);
    frame.focus();
  }, {once: true});
});
