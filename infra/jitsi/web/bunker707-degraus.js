/*
 * Bunker707: os degraus do video de quem apresenta (docs/30 D149). Carregado pelo custom-config.js (stable-11248) so no
 * iframe do nosso app, nunca no gravador.
 *
 * O navegador de quem apresenta manda cada video em tres versoes ao mesmo tempo, e o servidor da sala entrega a cada
 * pessoa a maior que cabe no pedido dela. Os tamanhos das tres versoes sao fixos na biblioteca do motor (so as taxas
 * vem da configuracao): a camera em 1080p sai em 180p, 360p e 1080p, e a tela em 270p, 540p e 1080p. Quem assiste com o
 * palco de ate 720 px pede "ate 720p" e, sem uma versao de 720p, recebe a de 360p: a imagem cai de 1080p direto para
 * 360p. Este arquivo troca as duas versoes menores por 360p e 720p, e a maior fica como esta:
 *
 *   camera ou tela de 1080p ou mais   360p (taxa do nivel standard) | 720p (taxa do nivel high) | a maior, sem mudar
 *
 * Como: a biblioteca aplica os tamanhos e as taxas pelo setParameters de cada envio (e pelo addTransceiver, quando ela
 * abre a conexao). Aqui os dois sao embrulhados: quando chegam as tres versoes com os fatores da biblioteca (6, 3, 1 na
 * camera de 1080p; 4, 2, 1 na tela) e o video deste navegador tem 1080 px de altura ou mais, os fatores das duas menores
 * viram altura/360 e altura/720 e as taxas delas viram as dos niveis standard e high do config.js (VIDEOQUALITY_BITRATE_*
 * do .env). Qualquer outro caso passa sem mudanca: a camera do aluno (360p), o palco em 720p, um video so, outro codec em
 * camadas. A troca de faixa (religar a camera) repoe os degraus, porque a biblioteca nem sempre os aplica de novo.
 *
 * O que a biblioteca continua achando: ela liga e desliga as versoes pelo pedido do servidor contando com 180p, 360p e
 * 1080p. Com pedido de ate 720p ela deixa ligadas as duas menores (aqui, 360p e 720p) e desliga a maior, que e o que se
 * quer; com pedido de ate 180p (a miniatura) fica so a menor, aqui de 360p, que o servidor entrega por ser a menor.
 *
 * Nada daqui fala com a rede nem toca na pagina. Tudo em try/catch: um erro aqui nunca derruba a sala, e sem este
 * arquivo o motor segue com os tamanhos dele.
 *
 * Conferido na tag fixada no .env.example (stable-11248; lib-jitsi-meet 2205): os fatores em TPCUtils
 * (_getVideoStreamEncodings), o setParameters em TraceablePeerConnection (_configureSenderEncodings e
 * _updateVideoSenderEncodings), e a escolha do servidor em SingleSourceAllocation (a altura de cada versao vem do quadro
 * recebido, nao do combinado). Mudou a tag, a conferencia se repete (docs/30 §6.2).
 */
(function () {
    'use strict';

    if (typeof window === 'undefined' || window.__bunker707Degraus) { return; }
    window.__bunker707Degraus = true;

    // As alturas das duas versoes menores e a altura minima do video para mexer nelas.
    var LOW_HEIGHT = 360;
    var MID_HEIGHT = 720;
    var MIN_SOURCE_HEIGHT = 1080;
    // As taxas de reserva, se o config.js nao trouxer as dos niveis standard e high.
    var LOW_BITRATE = 500000;
    var MID_BITRATE = 2500000;
    // Os fatores que a biblioteca usa, do menor video para o maior: a camera de 1080p e a tela.
    var ENGINE_FACTORS = { '6,3,1': true, '4,2,1': true };

    /** A taxa de um nivel (standard, high) no config.js desta instancia, para o codec em uso; sem ela, a de reserva. */
    function bitrateOf(level, codec, fallback) {
        try {
            var quality = window.config && window.config.videoQuality;
            var names = [ codec, 'vp8' ];

            for (var i = 0; i < names.length; i += 1) {
                var settings = quality && names[i] && quality[names[i]];
                var value = settings && settings.maxBitratesVideo && settings.maxBitratesVideo[level];

                if (typeof value === 'number' && value > 0) { return value; }
            }
        } catch (e) { /* segue com a de reserva */ }

        return fallback;
    }

    /** O codec negociado ("video/VP8" vira "vp8"), quando o pedido o traz. */
    function codecOf(codecs) {
        try {
            var mime = codecs && codecs[0] && codecs[0].mimeType;

            return typeof mime === 'string' ? mime.split('/').pop().toLowerCase() : '';
        } catch (e) { return ''; }
    }

    /** A altura do video deste navegador (a camera ou a tela); 0 quando nao ha como saber. */
    function heightOf(track) {
        try {
            if (!track || track.kind !== 'video' || typeof track.getSettings !== 'function') { return 0; }
            var height = track.getSettings().height;

            return typeof height === 'number' && height > 0 ? height : 0;
        } catch (e) { return 0; }
    }

    /**
     * Troca as duas versoes menores por 360p e 720p. So mexe quando sao tres versoes com os fatores da biblioteca e o
     * video tem 1080 px ou mais; devolve se mexeu. Aplicar duas vezes da o mesmo resultado.
     */
    function adjust(encodings, track, codecs) {
        var height = heightOf(track);

        if (height < MIN_SOURCE_HEIGHT || !encodings || encodings.length !== 3) { return false; }
        var order = [ 0, 1, 2 ];

        for (var i = 0; i < 3; i += 1) {
            var encoding = encodings[i];

            if (!encoding || typeof encoding.scaleResolutionDownBy !== 'number' || typeof encoding.maxBitrate !== 'number') { return false; }
        }
        // Do menor video (o maior fator) para o maior: o Firefox antigo manda as versoes na ordem contraria.
        order.sort(function (a, b) { return encodings[b].scaleResolutionDownBy - encodings[a].scaleResolutionDownBy; });
        var factors = order.map(function (index) { return encodings[index].scaleResolutionDownBy; }).join(',');

        if (!ENGINE_FACTORS[factors]) { return false; }
        var low = encodings[order[0]];
        var mid = encodings[order[1]];
        var top = encodings[order[2]];
        var codec = codecOf(codecs);
        // A do meio nunca passa da maior, nem a menor da do meio.
        var midBitrate = Math.min(bitrateOf('high', codec, MID_BITRATE), top.maxBitrate);
        var lowBitrate = Math.min(bitrateOf('standard', codec, LOW_BITRATE), midBitrate);

        low.scaleResolutionDownBy = height / LOW_HEIGHT;
        low.maxBitrate = lowBitrate;
        mid.scaleResolutionDownBy = height / MID_HEIGHT;
        mid.maxBitrate = midBitrate;

        return true;
    }

    try {
        var Sender = window.RTCRtpSender;
        var Connection = window.RTCPeerConnection;

        if (!Sender || !Sender.prototype || typeof Sender.prototype.setParameters !== 'function') { return; }
        var setParameters = Sender.prototype.setParameters;
        var replaceTrack = Sender.prototype.replaceTrack;

        // Todo pedido da biblioteca passa por aqui antes de chegar ao navegador.
        Sender.prototype.setParameters = function (parameters) {
            try { parameters && adjust(parameters.encodings, this.track, parameters.codecs); } catch (e) { /* segue como veio */ }

            return setParameters.apply(this, arguments);
        };

        // Religar a camera troca a faixa do envio sem um pedido novo: os degraus sao repostos aqui.
        if (typeof replaceTrack === 'function') {
            Sender.prototype.replaceTrack = function (track) {
                var sender = this;
                var result = replaceTrack.apply(sender, arguments);

                try {
                    if (track && result && typeof result.then === 'function') {
                        result.then(function () {
                            try {
                                var parameters = sender.getParameters();

                                if (parameters && adjust(parameters.encodings, sender.track, parameters.codecs)) {
                                    var pending = setParameters.call(sender, parameters);

                                    pending && typeof pending.catch === 'function' && pending.catch(function () { /* fica como estava */ });
                                }
                            } catch (e) { /* fica como estava */ }
                        }, function () { /* a troca falhou: quem chamou trata */ });
                    }
                } catch (e) { /* fica como estava */ }

                return result;
            };
        }

        // Quando a biblioteca abre a conexao ja com as tres versoes.
        if (Connection && Connection.prototype && typeof Connection.prototype.addTransceiver === 'function') {
            var addTransceiver = Connection.prototype.addTransceiver;

            Connection.prototype.addTransceiver = function (trackOrKind, init) {
                try { init && typeof trackOrKind === 'object' && adjust(init.sendEncodings, trackOrKind, null); } catch (e) { /* segue como veio */ }

                return addTransceiver.apply(this, arguments);
            };
        }
    } catch (e) {
        // Sem os degraus nossos, o motor segue com os tamanhos dele.
    }
})();
