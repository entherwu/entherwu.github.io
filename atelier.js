(()=>{
const bar=document.querySelector('header.top'),button=document.querySelector('#toggle'),nav=document.querySelector('#directory'),opening=document.querySelector('#opening'),sky=document.querySelector('.atmos div'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
const desktopNav=matchMedia('(min-width:961px)');desktopNav.addEventListener('change',()=>menu(false));function menu(on){bar.classList.toggle('open',on);button.setAttribute('aria-expanded',String(on));nav.inert=!desktopNav.matches&&!on}
menu(false);
button.onclick=()=>menu(!bar.classList.contains('open'));
bar.onclick=e=>{if(e.target.closest('a'))menu(false)};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu(false);button.focus()}});
const footer=document.getElementById("home-contact");
const navParent=nav.parentNode,navNext=nav.nextSibling;
function paint(){
const cover=document.querySelector('.view.on .case-band');
const midpoint=bar.offsetHeight/2;
const overFooter=footer && footer.offsetHeight>0 && footer.getBoundingClientRect().top<=midpoint;
bar.classList.toggle('over-footer',!!overFooter); bar.classList.toggle('over-cover',overFooter || (!!cover && cover.getBoundingClientRect().bottom>midpoint));
bar.classList.toggle('scrolled',scrollY>0);
const home=opening.offsetHeight>0,y=scrollY,h=innerHeight,t=reduce.matches?0:Math.min(1,y/h);
const progress=Math.min(1, Math.max(0,t/.44));
const fade=progress*progress*(3-2*progress);
opening.style.setProperty('--copy-opacity',1-fade);
opening.style.setProperty('--copy-shift',(-Math.min(64,h*.07)*fade)+'px');
const heroNav=home && y<h*.8;
// Let native scrolling move the desktop menu and copy in the same frame.
const inOpening=desktopNav.matches && heroNav;
if(inOpening && nav.parentNode!==opening)opening.append(nav);
if(!inOpening && nav.parentNode===opening)navParent.insertBefore(nav,navNext);
nav.classList.toggle('nav-faded',inOpening && fade===1);
bar.classList.toggle('paper',desktopNav.matches ? !heroNav : !home||y>h*.48);
bar.classList.toggle('compact',y>55||!home);
sky.style.transform='translate3d(0,'+(-t*6)+'%,0) scale('+(1+t*.09)+')';
}
reduce.addEventListener('change',paint);addEventListener('scroll',paint,{passive:true});addEventListener('hashchange',paint);addEventListener('resize',paint);paint();
})();
