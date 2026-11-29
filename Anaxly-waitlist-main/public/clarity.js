// Load Microsoft Clarity once the page is idle so it never competes with first paint.
window.addEventListener('load', function () {
  setTimeout(function () {
(function(c,l,a,r,i,t,y){
          c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
          t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
          y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
      })(window, document, "clarity", "script", "zl0kuafs8g");
  }, 1500)
})
