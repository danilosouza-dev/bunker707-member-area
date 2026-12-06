// O desenho que acompanha as cenas. No Clacut o desenho e so das cenas (syncSceneDrawingState, main/recorder.js, commit
// 3283423): a cena em uso desenha ou nao. No Live Bunker707 o desenho liga tambem pelo menu e pelo atalho (⌃⇧D), sem cena
// nenhuma; por isso a cena so manda no desenho quando ela muda:
// - entrar numa cena que desenha liga o desenho (mesmo que a pessoa o tenha desligado a mao na cena de antes);
// - sair da cena que desenha desliga;
// - sem cena pedindo o desenho, ele fica como a pessoa deixou.
'use strict';

/**
 * @returns {(estado: {overlay: {id: string}|null, baseSceneId: string|null, draw: boolean}) => boolean|null} a cada estado
 *   das cenas (camera/flutuante.js, getScenesState), o que fazer com o desenho: true liga, false desliga, null nao mexe
 */
function criarDesenhoDasCenas() {
  let vista = ''; // a cena por cima e a cena da camera da ultima vez
  let queria = false; // a cena de antes pedia o desenho

  return function decidir(estado) {
    const source = estado && typeof estado === 'object' ? estado : {};
    const assinatura = `${source.overlay ? source.overlay.id : ''}|${source.baseSceneId || ''}`;
    const trocou = assinatura !== vista;
    const antes = queria;
    vista = assinatura;
    queria = source.draw === true;
    if (queria) return trocou || !antes ? true : null;
    return antes ? false : null;
  };
}

module.exports = { criarDesenhoDasCenas };
