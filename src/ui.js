import { DAYS, ITEMS, UPGRADES } from './config.js';
import { GALLERY_ENTRIES, GalleryViewer3D } from './gallery3d.js';
import { analyzeAssemblySlots } from './game.js';

const BRAZILIAN_KIDS = [
  { name: 'Bianca', art: 'da', sub: 'a' },
  { name: 'Pedro', art: 'do', sub: 'o' },
  { name: 'Sofia', art: 'da', sub: 'a' },
  { name: 'Miguel', art: 'do', sub: 'o' },
  { name: 'Laura', art: 'da', sub: 'a' },
  { name: 'Lucas', art: 'do', sub: 'o' },
  { name: 'Alice', art: 'da', sub: 'a' },
  { name: 'Davi', art: 'do', sub: 'o' },
  { name: 'Manuela', art: 'da', sub: 'a' },
  { name: 'Gabriel', art: 'do', sub: 'o' },
  { name: 'Helena', art: 'da', sub: 'a' },
  { name: 'Matheus', art: 'do', sub: 'o' },
  { name: 'Valentina', art: 'da', sub: 'a' },
  { name: 'Arthur', art: 'do', sub: 'o' },
  { name: 'Júlia', art: 'da', sub: 'a' },
  { name: 'Rafael', art: 'do', sub: 'o' },
  { name: 'Cecília', art: 'da', sub: 'a' },
  { name: 'Heitor', art: 'do', sub: 'o' },
  { name: 'Clara', art: 'da', sub: 'a' },
  { name: 'Bernardo', art: 'do', sub: 'o' },
];

function getKidsForDayOrders(dayNum, orders) {
  const result = {};
  let cursor = ((dayNum - 1) * 5) % BRAZILIAN_KIDS.length;
  for (const [toyId, order] of Object.entries(orders || {})) {
    const kids = [];
    for (let i = 0; i < order.target; i++) {
      kids.push(BRAZILIAN_KIDS[cursor % BRAZILIAN_KIDS.length]);
      cursor += 1;
    }
    result[toyId] = kids;
  }
  return result;
}

function formatKidsPossessive(kids) {
  if (!kids || kids.length === 0) return '';
  const parts = kids.map((k) => `${k.art} ${k.name}`);
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

function formatKidsSubject(kids) {
  if (!kids || kids.length === 0) return 'as crianças';
  const shown = kids.slice(0, 4);
  const parts = shown.map((k) => `${k.sub} ${k.name}`);
  if (kids.length > 4) {
    return `${parts.join(', ')} e outras crianças`;
  }
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

const KID_LETTERS_BY_TOY = {
  car: [
    'Querido Papai Nouel, eu quero um carrinio vermelho bem rapido pra apostar corrida no corredor da sala!! Eu comi todo o brocolis (menos 2 pedaso que dei pro cachorro).',
    'Oi Papai Noel! Eu fui muito obidiente esse ano, só quebrei o vaso da vovó sem quere. Quero um carrinio de madeira pra fazer VRUM VRUM! Deixei bolacha na mesa.',
    'Papai Nouel, se sobrar um carrinio ai na fabrica manda pra mim! Eu prometo dividir com meu primo (só 5 minutinhos).',
  ],
  bear: [
    'Papai Nouel lindoo, eu queria muito um ursinio bem fofinho pra dormir comigo pq tenho medo do barulho da geladeira de noite. Prometo arrumar meu quarto amanha!',
    'Querido Noel, quero um ursinio de lacinho pra tomar chá comigo e com minha gata Pipoca. Eu escovei o dente quase todos os dias!',
    'Oi Papai Noel, me dá um ursinio bem gordinho pra eu abrasar quando tiver chovendo! Deixei um desenho seu na geladeira.',
  ],
  horse: [
    'Fala Papai Noel! Manda um cavalinio de balanso bem forte pq eu quero ser caubói na sala! Se a rena tiver com fome deixei uma cenoura na janela.',
    'Querido Papai Nouel, eu quero um cavalinio de madeira pra galopar até a cozinha! Prometo não bater o pé na parede dessa ves.',
    'Oi Noel! Quero muito um cavalinio que balansa! Vou botar o nome dele de Pé-de-Pano e dar capim de mentirinha.',
  ],
  train: [
    'Papai Nouel!! Quero um trenzinio que faz PIUÍÍÍ pra levar meus bonecos pra praia (a praia é o tapete do quarto). Meu irmao disse q vc nao existe mas eu sei q existe sim!',
    'Oi Papai Noel! Eu gosto muito de trem! Pode mandar um trenzinio bem colorido? Eu guardei todos os meus brinquedos hoje (embaixo da cama mas guardei).',
  ],
  robot: [
    'OLA PAPAI NOEL!! Quero um robô de corda que anda sozinho pra proteger meu quarto dos monstros do guarda-roupa! Ele precisa ser bem forte tá?',
    'Papai Nouel, manda um robô bem tecnologico pra me ajudar na licao de matematica! Se ele nao souber contar tudo bem, eu brinco igual.',
  ],
  doll: [
    'Oi Papai Noel querido, quero uma bonequinia de vestido bonito pra ser minha melhor amiga! Deixei um copo de leite (se tiver quente é pq o microondas esquentou demais).',
    'Querido Papai Nouel, eu queria uma bonequinia bem fofa pra pentear o cabelo dela! Eu fui muito boazinha e até emprestei minha borracha na escola.',
  ],
  drum: [
    'Querido Papai Nouel, eu quero um tamborzinio BEM BARULHENTO pra tocar musica todo dia 6 da manha!! Minha mae falou pra pedir outra coisa mas eu quero tambor mesmo kkk',
    'Oi Papai Noel! Quero um tamborzinio pra montar uma banda com as panelas da cozinha! Prometo tocar bem baixinho (mentira, bem alto!).',
  ],
  music_box: [
    'Papai Noel, quero uma caixinia de musica com bailarina pra dar de presente pra minha irmazinha parar de chorar. Eu fui um otimo irmao (na maioria dos dias).',
    'Querido Papai Nouel, eu amo musica bonita! Quero uma caixinia musical que gira a bailarina pra eu dormir ouvindo musiquinha.',
  ],
  nutcracker: [
    'Querido Papai Nouel, eu vi um soldadinio quebra-noses no desenho e achei ele muito chique! Quero um pra guardar minha estante e quebrar amendoim.',
    'Oi Noel! Quero um quebra-noses de chapéu grandao pra ser o guarda do meu quarto! Prometo não dar nozes de verdade pra não quebrar o dente dele.',
  ],
  jack_in_box: [
    'Oi Noel! Quero uma caixa surpresa com palhasinho que pula pra dar susto no meu pai quando ele tiver no sofa hehehe. Prometo nao rir muito alto!',
    'Papai Nouel!! Manda uma caixinha surpresa bem engraçada pra fazer minha vó dar risada! Eu me comportei nota 10 (ou 9,5).',
  ],
};

function getKidLetterText(toyId, kidIndex) {
  const pool = KID_LETTERS_BY_TOY[toyId] || [
    'Querido Papai Nouel, eu me comportei muito bem esse ano e queria muito esse briquedo! Deixei biscoito na mesa!',
  ];
  return pool[kidIndex % pool.length];
}

const OUTRO_STORY_SLIDES = [
  {
    img: './assets/ending_1.jpg',
    text: 'Todos os brinquedos ficaram prontos e o trenó está lotado até a borda! Papai Noel comemora radiante com o pequeno duende antes de levantar voo sob a neve.',
  },
  {
    img: './assets/ending_2.jpg',
    text: 'Ho Ho Ho! O trenó dourado cruza o céu estrelado guiado pelo nariz brilhante do Rudolph, deixando um rastro mágico de poeira dourada sobre a cidade adormecida.',
  },
  {
    img: './assets/ending_3.jpg',
    text: 'Com muito carinho, Papai Noel entrega carrinhos, ursinhos, cavalinhos e trenzinhos debaixo das árvores iluminadas — nenhum pedido ficou para trás!',
  },
  {
    img: './assets/ending_4.jpg',
    text: 'Amanhece o Dia de Natal! Bianca, Pedro, Sofia, Miguel e todas as crianças acordam radiantes abraçando seus brinquedos novos. Natal salvo graças a você!',
  },
];

const INTRO_STORY_SLIDES = [
  {
    img: './assets/story_1.jpg',
    text: 'Véspera de Natal na Oficina do Noel... As cartas das crianças não param de chegar e os pedidos estão atrasados! Papai Noel olha o relógio preocupado: sozinho, não vai dar conta de tudo antes da meia-noite.',
  },
  {
    img: './assets/story_2.jpg',
    text: 'É então que ele chama o seu ajudante mais ágil e caprichoso: você! Com serra, linha, tinta e muita agilidade, o pequeno duende arregaça as mangas pronto para salvar o Natal.',
  },
  {
    img: './assets/story_3.jpg',
    text: 'O trenó já espera lá fora sob a neve e o sino logo vai tocar. Organize sua oficina, capriche em cada brinquedo e vamos fazer este Natal inesquecível!',
  },
];

const TOY_RECIPE_BOOK = [
  {
    toyId: 'car',
    unlockDay: 1,
    steps: [
      { kind: 'item', id: 'wood', label: 'Madeira' },
      { kind: 'station', emoji: '🪚', label: 'Carpintaria' },
      { kind: 'item', id: 'car_base', label: 'Base de Carrinho' },
      { kind: 'plus' },
      { kind: 'item', id: 'paint', label: 'Tinta' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'car', label: 'Carrinho' },
    ],
  },
  {
    toyId: 'bear',
    unlockDay: 2,
    steps: [
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'station', emoji: '🧵', label: 'Costura' },
      { kind: 'item', id: 'plush_part', label: 'Pelúcia Base' },
      { kind: 'plus' },
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'bear', label: 'Ursinho' },
    ],
  },
  {
    toyId: 'horse',
    unlockDay: 2,
    steps: [
      { kind: 'item', id: 'wood', label: 'Madeira' },
      { kind: 'station', emoji: '🪚', label: 'Carpintaria' },
      { kind: 'item', id: 'horse_base', label: 'Base de Cavalinho' },
      { kind: 'plus' },
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'horse', label: 'Cavalinho' },
    ],
  },
  {
    toyId: 'train',
    unlockDay: 3,
    steps: [
      { kind: 'item', id: 'wood', label: '2× Madeira' },
      { kind: 'station', emoji: '🪚', label: 'Carpintaria' },
      { kind: 'item', id: 'train_base', label: 'Base de Trem' },
      { kind: 'plus' },
      { kind: 'item', id: 'spring', label: 'Mola' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'train', label: 'Trenzinho' },
    ],
  },
  {
    toyId: 'robot',
    unlockDay: 3,
    steps: [
      { kind: 'item', id: 'paint', label: 'Tinta' },
      { kind: 'plus' },
      { kind: 'item', id: 'spring', label: 'Mola' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'robot', label: 'Robô' },
    ],
  },
  {
    toyId: 'doll',
    unlockDay: 4,
    steps: [
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'station', emoji: '🧵', label: 'Costura' },
      { kind: 'item', id: 'plush_part', label: 'Pelúcia Base' },
      { kind: 'plus' },
      { kind: 'item', id: 'paint', label: 'Tinta' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'doll', label: 'Boneca' },
    ],
  },
  {
    toyId: 'drum',
    unlockDay: 4,
    steps: [
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'plus' },
      { kind: 'item', id: 'paint', label: 'Tinta' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'drum', label: 'Tamborzinho' },
    ],
  },
  {
    toyId: 'music_box',
    unlockDay: 5,
    steps: [
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'station', emoji: '🧵', label: 'Costura' },
      { kind: 'item', id: 'plush_part', label: 'Pelúcia Base' },
      { kind: 'plus' },
      { kind: 'item', id: 'spring', label: 'Mola' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'music_box', label: 'Caixinha Musical' },
    ],
  },
  {
    toyId: 'nutcracker',
    unlockDay: 5,
    steps: [
      { kind: 'item', id: 'wood', label: 'Madeira' },
      { kind: 'station', emoji: '🪚', label: 'Carpintaria' },
      { kind: 'item', id: 'nutcracker_base', label: 'Base de Quebra-Nozes' },
      { kind: 'plus' },
      { kind: 'item', id: 'plush_part', label: 'Pelúcia Base' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'nutcracker', label: 'Quebra-Nozes' },
    ],
  },
  {
    toyId: 'jack_in_box',
    unlockDay: 6,
    steps: [
      { kind: 'item', id: 'fabric', label: 'Tecido' },
      { kind: 'plus' },
      { kind: 'item', id: 'spring', label: 'Mola' },
      { kind: 'station', emoji: '🛠️', label: 'Montagem' },
      { kind: 'item', id: 'jack_in_box', label: 'Caixa Surpresa' },
    ],
  },
];

const BRIEFING_PATHS = {
  car: '🪵 Madeira → 🪚 Carpintaria (Base Carrinho) + 🎨 Tinta → 🛠️ Montagem',
  bear: '🧶 Tecido → 🧵 Costura (Pelúcia) + 🧶 Tecido → 🛠️ Montagem',
  horse: '🪵 Madeira → 🪚 Carpintaria (Base Cavalinho) + 🧶 Tecido → 🛠️ Montagem',
  train: '2× (🪵 Madeira → 🪚 Carpintaria Base Trem) + ⚙️ Mola → 🛠️ Montagem',
  robot: '🎨 Tinta + ⚙️ Mola → 🛠️ Montagem',
  doll: '🧶 Tecido → 🧵 Costura (Pelúcia) + 🎨 Tinta → 🛠️ Montagem',
  drum: '🧶 Tecido + 🎨 Tinta → 🛠️ Montagem',
  music_box: '🧶 Tecido → 🧵 Costura (Pelúcia) + ⚙️ Mola → 🛠️ Montagem',
  nutcracker: '🪵 Madeira → 🪚 Carpintaria (Base Quebra-Nozes) + 🧵 Pelúcia → 🛠️ Montagem',
  jack_in_box: '🧶 Tecido + ⚙️ Mola → 🛠️ Montagem',
};

function renderItemIconHtml(itemId) {
  if (itemId === 'car_base') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 15.5V10.5L8 6H15.5L20.5 10.5V15.5Z" fill="#e4b172" stroke="#341e12" stroke-width="1.7" stroke-linejoin="round"/>
      <circle cx="8" cy="16.5" r="2.4" fill="#9c5c28" stroke="#341e12" stroke-width="1.3"/>
      <circle cx="16" cy="16.5" r="2.4" fill="#9c5c28" stroke="#341e12" stroke-width="1.3"/>
    </svg>`;
  }
  if (itemId === 'horse_base') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.2 12.2C5.2 10.6 6.4 9.7 8.4 9.7H12.2L14.1 6.1C14.5 5.2 15.2 4.4 16.1 4.2L16.5 5.6L19.1 7.1C19.6 7.4 19.6 8.2 19 8.6L17.4 9.5L15.7 9.1L14.9 11.4V15.4H13.1V13.2H8.9V15.4H7.1V12.8L5.2 13.7Z" fill="#e4b172" stroke="#341e12" stroke-width="1.45" stroke-linejoin="round"/>
      <path d="M4.2 16.2Q12 20.6 19.8 16.2" fill="none" stroke="#9c5c28" stroke-width="2.3" stroke-linecap="round"/>
      <path d="M4.2 16.2Q12 20.6 19.8 16.2" fill="none" stroke="#341e12" stroke-width="0.7" stroke-linecap="round"/>
    </svg>`;
  }
  if (itemId === 'train_base') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="10.5" width="11" height="6" rx="1.6" fill="#e4b172" stroke="#341e12" stroke-width="1.6"/>
      <rect x="13" y="6" width="7" height="10.5" rx="1.5" fill="#d49550" stroke="#341e12" stroke-width="1.6"/>
      <rect x="5.5" y="6" width="3" height="4.5" fill="#d49550" stroke="#341e12" stroke-width="1.4"/>
    </svg>`;
  }
  if (itemId === 'nutcracker_base') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="8" y="3.5" width="8" height="4.5" rx="1.2" fill="#d49550" stroke="#341e12" stroke-width="1.5"/>
      <circle cx="12" cy="10.5" r="3" fill="#e4b172" stroke="#341e12" stroke-width="1.5"/>
      <rect x="7.8" y="13.5" width="8.4" height="7" rx="1.5" fill="#d49550" stroke="#341e12" stroke-width="1.5"/>
    </svg>`;
  }
  if (itemId === 'wood_part') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <g transform="rotate(-14 12 12)">
        <rect x="2.5" y="12.5" width="19" height="5.2" rx="1.4" fill="#c97b38" stroke="#341e12" stroke-width="1.6"/>
        <rect x="2.5" y="6.2" width="19" height="5.2" rx="1.4" fill="#f0c487" stroke="#341e12" stroke-width="1.6"/>
        <path d="M5.5 8.8H14.5M8.5 15.1H18" stroke="#8b4e24" stroke-width="1.3" stroke-linecap="round"/>
      </g>
    </svg>`;
  }
  if (itemId === 'plush_part') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4.2" fill="#d49a6a" stroke="#341e12" stroke-width="1.7"/>
      <ellipse cx="12" cy="16" rx="5.8" ry="4.6" fill="#d49a6a" stroke="#341e12" stroke-width="1.7"/>
      <path d="M10 14.5L14 17.5M14 14.5L10 17.5" stroke="#fff3e0" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`;
  }
  if (itemId === 'spring') {
    return `<svg class="hud-item-svg" viewBox="0 0 24 24" aria-hidden="true">
      <ellipse cx="12" cy="7.5" rx="6.5" ry="2.5" fill="none" stroke="#341e12" stroke-width="3.6"/>
      <ellipse cx="12" cy="12" rx="6.5" ry="2.5" fill="none" stroke="#341e12" stroke-width="3.6"/>
      <ellipse cx="12" cy="16.5" rx="6.5" ry="2.5" fill="none" stroke="#341e12" stroke-width="3.6"/>
      <ellipse cx="12" cy="7.5" rx="6.5" ry="2.5" fill="none" stroke="#dbe4ee" stroke-width="1.8"/>
      <ellipse cx="12" cy="12" rx="6.5" ry="2.5" fill="none" stroke="#dbe4ee" stroke-width="1.8"/>
      <ellipse cx="12" cy="16.5" rx="6.5" ry="2.5" fill="none" stroke="#dbe4ee" stroke-width="1.8"/>
    </svg>`;
  }
  return `<span>${ITEMS[itemId]?.emoji || '🎁'}</span>`;
}

function formatTime(seconds) {
  const secs = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(secs / 60);
  const remSecs = String(secs % 60).padStart(2, '0');
  return `${mins}:${remSecs}`;
}

export class UIManager {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.topHud = document.getElementById('top-hud');
    this.bottomHud = document.getElementById('bottom-hud');
    this.recipesPanel = document.getElementById('recipes-panel');
    this.dayLabel = document.getElementById('hud-day-label');
    this.ordersEl = document.getElementById('hud-orders');
    this.timerText = document.getElementById('hud-timer-text');
    this.clockDial = document.getElementById('hud-clock-dial');
    this.coinsEl = document.getElementById('hud-coins');
    this.trayEl = document.getElementById('hud-tray');
    this.queueCountEl = document.getElementById('hud-queue-count');
    this.recipesEl = document.getElementById('hud-recipes');
    this.tooltip = document.getElementById('hover-tooltip');
    this.pickerLayer = document.getElementById('carpentry-picker-layer');
    this.layoutBar = document.getElementById('layout-editor-bar');
    this.backdrop = document.getElementById('overlay-backdrop');
    this.card = document.getElementById('overlay-card');
    this.muteBtn = document.getElementById('btn-mute');
    this.pauseBtn = document.getElementById('btn-pause');
    this.clearQueueBtn = document.getElementById('btn-clear-queue');

    this.lastOverlayKey = null;
    this.lastOrdersKey = null;
    this.lastTrayKey = null;
    this.lastRecipesKey = null;
    this.lastPickerKey = null;
    this.lastLayoutKey = null;

    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.pauseBtn.addEventListener('click', () => this.callbacks.onTogglePause());
    this.clearQueueBtn.addEventListener('click', () => this.callbacks.onClearQueue());
    this.recipesPanel.addEventListener('click', () => this.callbacks.onOpenRecipes());
    this.recipesPanel.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.callbacks.onOpenRecipes();
      }
    });
    this.ordersEl.addEventListener('click', (e) => {
      const card = e.target.closest('.order-card[data-order-toy]');
      if (card) {
        this.callbacks.onOpenLetters?.(card.dataset.orderToy);
      }
    });
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.callbacks.onBackdropClick();
      }
    });
  }

  updateMuteIcon(muted) {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  updateTooltip(station, _clientX, _clientY, hoverPart = null) {
    if (!station || !station.unlocked) {
      this.tooltip.classList.add('hidden');
      return;
    }

    let titleText = station.name;
    let statusText = '';
    if (hoverPart === 'ready_item' && station.state === 'ready' && station.readyItem) {
      titleText = `✨ ${ITEMS[station.readyItem].name}`;
      statusText = 'Pronto';
    } else if (station.state === 'ready' && station.readyItem) {
      statusText = `Pronto: ${ITEMS[station.readyItem].name}`;
    } else if (station.state === 'processing') {
      const rem = Math.max(0, station.totalTime - station.progress).toFixed(1);
      statusText = `${rem}s`;
    } else if (station.type === 'assembly' && station.targetToy) {
      statusText = ITEMS[station.targetToy]?.name || '';
    }

    this.tooltip.innerHTML = statusText
      ? `<strong>${titleText}</strong><span>• ${statusText}</span>`
      : `<strong>${titleText}</strong>`;
    this.tooltip.classList.remove('hidden');
  }

  renderHUD(game) {
    const showHud =
      game.status === 'playing' ||
      game.status === 'paused' ||
      game.status === 'day_intro' ||
      game.status === 'recipes' ||
      game.status === 'letters';
    this.topHud.classList.toggle('hidden', !showHud);
    this.bottomHud.classList.toggle('hidden', !showHud);
    this.recipesPanel.classList.toggle('hidden', !showHud);

    if (!showHud) return;

    this.dayLabel.textContent = `OFICINA DO NOEL • DIA ${game.currentDay}`;
    this.coinsEl.textContent = String(game.coins);

    // Compact Orders (emoji + 0/3) — only rebuild DOM when counts change
    const ordersKey = Object.entries(game.orders)
      .map(([id, o]) => `${id}:${o.delivered}/${o.target}`)
      .join('|');
    if (ordersKey !== this.lastOrdersKey) {
      this.lastOrdersKey = ordersKey;
      this.ordersEl.innerHTML = Object.entries(game.orders)
        .map(([toyId, order]) => {
          const item = ITEMS[toyId];
          const done = order.delivered >= order.target;
          return `<div class="order-card order-card-clickable ${done ? 'done' : ''}" data-order-toy="${toyId}" title="${item.name} — clique para ler as cartinhas!">
            <span>${item.emoji}</span>
            <strong>${order.delivered}/${order.target}</strong>
          </div>`;
        })
        .join('');
    }

    // Round Clock Dial
    this.timerText.textContent = formatTime(game.timeLeft);
    const ratio = Math.max(0, Math.min(1, game.timeLeft / game.dayDuration));
    const deg = Math.round(ratio * 360);
    const dialColor = ratio < 0.2 ? '#e63946' : ratio < 0.4 ? '#ffd166' : '#52b788';
    this.clockDial.style.background = `conic-gradient(${dialColor} 0deg ${deg}deg, rgba(20, 12, 6, 0.55) ${deg}deg 360deg)`;
    this.clockDial.classList.toggle('low', ratio < 0.2);

    // Compact Tray slots — only rebuild DOM when tray or capacity changes
    const cap = game.getTrayCapacity();
    const trayKey = `${cap}:${game.elf.tray.join(',')}`;
    if (trayKey !== this.lastTrayKey) {
      this.lastTrayKey = trayKey;
      let trayHtml = '';
      for (let i = 0; i < cap; i++) {
        const itemId = game.elf.tray[i];
        if (itemId) {
          const item = ITEMS[itemId];
          trayHtml += `<div class="tray-slot filled" title="${item.name}">${renderItemIconHtml(itemId)}</div>`;
        } else {
          trayHtml += `<div class="tray-slot" title="Espaço livre">·</div>`;
        }
      }
      this.trayEl.innerHTML = trayHtml;
    }

    // Queued count badge on compact Clear Queue button
    const totalQueued = game.actionQueue.length + (game.elf.activeTargetStationId ? 1 : 0);
    this.queueCountEl.textContent = String(totalQueued);
    this.queueCountEl.classList.toggle('hidden', totalQueued === 0);

    // Full visual Recipe list — only rebuild when active day orders change so clicks never drop!
    const activeToyIds = Object.keys(game.orders);
    const recipesKey = activeToyIds.join(',');
    if (recipesKey !== this.lastRecipesKey) {
      this.lastRecipesKey = recipesKey;
      const neededParts = new Set();
      for (const toyId of activeToyIds) {
        for (const ingId of Object.keys(ITEMS[toyId]?.ingredients || {})) {
          if (ITEMS[ingId]?.category === 'part') neededParts.add(ingId);
        }
      }

      const recipeRows = [];
      for (const baseId of ['car_base', 'horse_base', 'train_base', 'nutcracker_base']) {
        if (neededParts.has(baseId)) {
          const item = ITEMS[baseId];
          const wCost = item.woodCost || 1;
          const woodHtml = wCost > 1 ? `<span>${wCost}×</span><span>🪵</span>` : '<span>🪵</span>';
          recipeRows.push(
            `<div class="recipe-pill recipe-pill-base" title="${item.name}: leve ${wCost}× Madeira na Carpintaria e escolha ${item.shortName}">
              ${renderItemIconHtml(baseId)}<span>=</span>${woodHtml}<span>+</span><span>🪚</span>
            </div>`
          );
        }
      }
      if (neededParts.has('plush_part')) {
        recipeRows.push(
          `<div class="recipe-pill recipe-pill-base" title="Pelúcia Base: leve Tecido na Costura">
            ${renderItemIconHtml('plush_part')}<span>=</span><span>🧶</span><span>+</span><span>🧵</span>
          </div>`
        );
      }
      for (const toyId of activeToyIds) {
        const toy = ITEMS[toyId];
        const parts = Object.entries(toy.ingredients)
          .map(([ingId, qty]) => `${qty > 1 ? `<span>${qty}×</span>` : ''}${renderItemIconHtml(ingId)}`)
          .join('<span>+</span>');
        const fullTitle = `${toy.name}: leve ${Object.entries(toy.ingredients)
          .map(([ingId, qty]) => `${qty > 1 ? `${qty}× ` : ''}${ITEMS[ingId].name}`)
          .join(' + ')} na Bancada de Montagem`;
        recipeRows.push(
          `<div class="recipe-pill" title="${fullTitle}"><span>${toy.emoji}</span><span>=</span>${parts}</div>`
        );
      }
      this.recipesEl.innerHTML = recipeRows.join('');
    }
  }

  renderCarpentryPickers(game, projectStationFn) {
    if (!this.pickerLayer) return;
    if (game.status !== 'playing') {
      if (this.lastPickerKey !== '') {
        this.lastPickerKey = '';
        this.pickerLayer.innerHTML = '';
      }
      return;
    }

    const choosingStations = game.stations.filter(
      (st) => st.unlocked && st.state === 'choosing' && st.chooseOptions?.length > 0
    );

    const key = choosingStations
      .map((st) => `${st.id}:${st.type}:${st.inputBuffer || 1}:${st.chooseOptions.join(',')}`)
      .join('|');

    if (key !== this.lastPickerKey) {
      this.lastPickerKey = key;
      this.pickerLayer.innerHTML = choosingStations
        .map((st) => {
          const isAsm = st.type === 'assembly';
          const qty = Math.max(1, st.inputBuffer || 1);
          const titleLabel = isAsm
            ? '🛠️ Montar qual brinquedo?'
            : qty > 1
            ? `🪚 Esculpir (${qty}×):`
            : '🪚 Esculpir molde:';
          const btns = st.chooseOptions
            .map((itemId) => {
              const item = ITEMS[itemId];
              const costTag = !isAsm && (item.woodCost || 1) > 1 ? ` (${item.woodCost}🪵)` : '';
              return `<button class="picker-btn" data-station="${st.id}" data-item="${itemId}" title="${isAsm ? 'Montar' : 'Esculpir'} ${item.name}">
                ${renderItemIconHtml(itemId)}
                <span>${item.shortName || item.name}${costTag}</span>
              </button>`;
            })
            .join('');
          return `<div class="carpentry-picker" data-picker-station="${st.id}">
            <span class="picker-title">${titleLabel}</span>
            <div class="picker-options">${btns}</div>
          </div>`;
        })
        .join('');

      this.pickerLayer.querySelectorAll('.picker-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onChooseProcessor?.(btn.dataset.station, btn.dataset.item);
        });
      });
    }

    // Keep floating pickers anchored cleanly over each Carpentry station
    for (const st of choosingStations) {
      const el = this.pickerLayer.querySelector(`[data-picker-station="${st.id}"]`);
      if (!el) continue;
      const pos = projectStationFn(st, 2.3);
      el.style.left = `${Math.round(pos.x)}px`;
      el.style.top = `${Math.round(pos.y)}px`;
    }
  }

  renderLayoutBar(game) {
    if (!this.layoutBar) return;
    const isLayout = game.status === 'layout';
    this.layoutBar.classList.toggle('hidden', !isLayout);
    if (!isLayout) {
      this.lastLayoutKey = null;
      return;
    }

    const movable = game.stations.filter((st) => st.unlocked && st.movable !== false);
    const key = `${game.currentDay}:${game.selectedLayoutStationId}:${movable.map((s) => `${s.id}@${s.gx},${s.gy}`).join('|')}`;
    if (key === this.lastLayoutKey) return;
    this.lastLayoutKey = key;

    const iconFor = (st) => {
      if (st.output === 'wood') return '🪵';
      if (st.output === 'paint') return '🎨';
      if (st.output === 'fabric') return '🧶';
      if (st.output === 'spring') return '⚙️';
      if (st.kind === 'carpentry') return '🪚';
      if (st.kind === 'sewing') return '🧵';
      if (st.type === 'assembly') return '🛠️';
      if (st.type === 'trash') return '🗑️';
      return '📦';
    };

    const chipsHtml = movable
      .map((st) => {
        const blocks = (st.footprint?.w || 1) * (st.footprint?.h || 1);
        const sel = st.id === game.selectedLayoutStationId ? 'selected' : '';
        return `<button class="layout-chip ${sel}" data-layout-id="${st.id}">
          <span>${iconFor(st)}</span>
          <span>${st.name}</span>
          <span class="layout-size-badge">${blocks} ${blocks === 1 ? 'bloco' : 'blocos'}</span>
        </button>`;
      })
      .join('');

    this.layoutBar.innerHTML = `
      <div class="layout-bar-head">
        <div>
          <div class="layout-bar-title">📐 Organizar Oficina • Dia ${game.currentDay}</div>
          <div class="layout-bar-hint">Selecione uma estação abaixo e clique no grid verde no pátio para posicionar.</div>
        </div>
        <div class="layout-bar-actions">
          <button id="layout-reset-btn" class="btn-secondary">↺ Padrão</button>
          <button id="layout-done-btn" class="btn-primary">✅ Começar Turno ▶</button>
        </div>
      </div>
      <div class="layout-palette">${chipsHtml}</div>
    `;

    this.layoutBar.querySelectorAll('.layout-chip').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onSelectLayoutStation?.(btn.dataset.layoutId));
    });
    this.layoutBar.querySelector('#layout-reset-btn')?.addEventListener('click', () => this.callbacks.onResetLayout?.());
    this.layoutBar.querySelector('#layout-done-btn')?.addEventListener('click', () => this.callbacks.onFinishLayout?.());
  }

  _disposeGallery() {
    if (this.galleryViewer) {
      this.galleryViewer.dispose();
      this.galleryViewer = null;
    }
  }

  renderOverlay(game, hasSave) {
    if (game.status === 'playing' || game.status === 'layout') {
      this._disposeGallery();
      this.backdrop.classList.add('hidden');
      this.lastOverlayKey = null;
      return;
    }

    const gfxKey = game.graphicsSettings
      ? `${game.graphicsSettings.quality}:${game.graphicsSettings.fpsCap}:${game.graphicsSettings.showFps}`
      : '';
    const overlayKey = `${game.status}:${game.currentDay}:${game.storySlide || 0}:${game.lettersFilterToyId || ''}:${game.coins}:${JSON.stringify(game.upgrades)}:${hasSave}:${gfxKey}`;
    if (overlayKey === this.lastOverlayKey) {
      if (game.status === 'intro_story' || game.status === 'outro_story') {
        const fill = this.card.querySelector('#story-progress-fill');
        if (fill) {
          const pct = Math.max(0, Math.min(100, ((game.storyTimer || 0) / 6.5) * 100));
          fill.style.width = `${pct.toFixed(1)}%`;
        }
      }
      return;
    }
    this.lastOverlayKey = overlayKey;

    if (game.status !== 'gallery') {
      this._disposeGallery();
    }

    this.backdrop.classList.remove('hidden');
    this.card.classList.toggle('splash-card', game.status === 'splash');
    this.card.classList.toggle('story-card', game.status === 'intro_story' || game.status === 'outro_story');
    this.card.classList.toggle('gallery-card', game.status === 'gallery');
    this.card.classList.toggle('day-win-card', game.status === 'day_win');

    if (game.status === 'intro_story' || game.status === 'outro_story') {
      const isOutro = game.status === 'outro_story';
      const slides = isOutro ? OUTRO_STORY_SLIDES : INTRO_STORY_SLIDES;
      const idx = Math.min(slides.length - 1, Math.max(0, game.storySlide || 0));
      const slide = slides[idx];
      const dotsHtml = slides
        .map((_, i) => `<span class="story-dot ${i === idx ? 'active' : ''}"></span>`)
        .join('');
      const isLast = idx === slides.length - 1;

      this.card.innerHTML = `
        <div class="story-frame" id="story-frame" title="Clique para avançar">
          <img class="story-img" src="${slide.img}" alt="${isOutro ? 'Final' : 'História'} ${idx + 1}" />
          <button id="ov-story-skip" class="story-skip-btn">Pular ⏭</button>
        </div>
        <div class="story-caption-box">${slide.text}</div>
        <div class="story-footer">
          <div class="story-dots">${dotsHtml}</div>
          <div class="story-progress-track">
            <div id="story-progress-fill" class="story-progress-fill"></div>
          </div>
          <button id="ov-story-next" class="btn-primary">${isLast ? (isOutro ? 'Ver Troféu! 🏆' : 'Começar! ▶') : 'Próximo →'}</button>
        </div>
      `;
      this.card.querySelector('#story-frame')?.addEventListener('click', (e) => {
        if (e.target.closest('#ov-story-skip')) return;
        this.callbacks.onStoryNext?.();
      });
      this.card.querySelector('#ov-story-next')?.addEventListener('click', () => this.callbacks.onStoryNext?.());
      this.card.querySelector('#ov-story-skip')?.addEventListener('click', () => this.callbacks.onStorySkip?.());
      return;
    }

    if (game.status === 'splash') {
      this.card.innerHTML = `
        <img class="title-logo-img" src="./assets/logo.png" alt="Oficina do Noel" />
        <button id="ov-press-start" class="btn-primary btn-press-start">▶ Aperte para Iniciar</button>
      `;
      this.card.querySelector('#ov-press-start')?.addEventListener('click', () => this.callbacks.onPressStart?.());
      return;
    }

    if (game.status === 'title') {
      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <img class="menu-logo-img" src="./assets/logo.png" alt="Oficina do Noel" />
          <span class="modal-badge">🎄 Menu Principal 🎄</span>
        </div>
        <div class="main-menu-stack">
          ${
            hasSave
              ? `<button id="ov-continue" class="btn-primary">▶ Carregar Jogo (Dia ${game.maxUnlockedDay})</button>
                 <button id="ov-new" class="btn-secondary">✨ Iniciar Novo Jogo</button>`
              : `<button id="ov-start" class="btn-primary">✨ Iniciar Novo Jogo</button>
                 <button class="btn-secondary" disabled>📂 Carregar Jogo (sem save)</button>`
          }
          <button id="ov-gallery" class="btn-secondary">🎁 Galeria 3D</button>
          <button id="ov-settings" class="btn-secondary">⚙️ Gráficos</button>
          <button id="ov-credits" class="btn-secondary">📜 Créditos</button>
        </div>
      `;
      this.card.querySelector('#ov-start')?.addEventListener('click', () => this.callbacks.onStartNewGameWithStory?.());
      this.card.querySelector('#ov-continue')?.addEventListener('click', () => this.callbacks.onStartDay(game.maxUnlockedDay));
      this.card.querySelector('#ov-new')?.addEventListener('click', () => this.callbacks.onResetGame());
      this.card.querySelector('#ov-gallery')?.addEventListener('click', () => this.callbacks.onOpenGallery?.());
      this.card.querySelector('#ov-settings')?.addEventListener('click', () => this.callbacks.onOpenSettings?.());
      this.card.querySelector('#ov-credits')?.addEventListener('click', () => this.callbacks.onOpenCredits?.());
      return;
    }

    if (game.status === 'settings') {
      const gfx = game.graphicsSettings || { quality: 'high', fpsCap: 60, showFps: false };
      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">⚙️ Desempenho</span>
          <h2>Gráficos e FPS</h2>
        </div>
        <p class="overlay-subtitle">Ajuste a qualidade visual para rodar liso em qualquer PC ou celular!</p>
        <div class="settings-body">
          <div class="settings-group">
            <span class="settings-label">🎨 Qualidade Gráfica</span>
            <div class="settings-options">
              <button class="settings-opt-btn ${gfx.quality === 'low' ? 'active' : ''}" data-quality="low" type="button">
                <strong>⚡ Leve</strong>
                <small>Sem sombras • Máximo FPS</small>
              </button>
              <button class="settings-opt-btn ${gfx.quality === 'medium' ? 'active' : ''}" data-quality="medium" type="button">
                <strong>⚖️ Médio</strong>
                <small>Equilibrado • Ideal mobile</small>
              </button>
              <button class="settings-opt-btn ${gfx.quality === 'high' ? 'active' : ''}" data-quality="high" type="button">
                <strong>🌟 Alto</strong>
                <small>Sombras suaves • Neve total</small>
              </button>
            </div>
          </div>
          <div class="settings-row-split">
            <div class="settings-group">
              <span class="settings-label">🎞️ Limite de FPS</span>
              <div class="settings-options settings-options-2">
                <button class="settings-opt-btn ${gfx.fpsCap === 30 ? 'active' : ''}" data-fps="30" type="button">
                  <strong>30 FPS</strong>
                  <small>Mais leve</small>
                </button>
                <button class="settings-opt-btn ${gfx.fpsCap === 60 ? 'active' : ''}" data-fps="60" type="button">
                  <strong>60 FPS</strong>
                  <small>Mais fluido</small>
                </button>
              </div>
            </div>
            <div class="settings-group">
              <span class="settings-label">📊 Contador de FPS</span>
              <div class="settings-options settings-options-2">
                <button class="settings-opt-btn ${!gfx.showFps ? 'active' : ''}" data-show-fps="0" type="button">
                  <strong>Ocultar</strong>
                </button>
                <button class="settings-opt-btn ${gfx.showFps ? 'active' : ''}" data-show-fps="1" type="button">
                  <strong>Mostrar</strong>
                </button>
              </div>
            </div>
          </div>
        </div>
        <div class="btn-row">
          <button id="ov-settings-close" class="btn-primary">✓ Voltar</button>
        </div>
      `;
      this.card.querySelectorAll('[data-quality]').forEach((btn) => {
        btn.addEventListener('click', () => this.callbacks.onChangeGraphics?.({ quality: btn.dataset.quality }));
      });
      this.card.querySelectorAll('[data-fps]').forEach((btn) => {
        btn.addEventListener('click', () => this.callbacks.onChangeGraphics?.({ fpsCap: Number(btn.dataset.fps) }));
      });
      this.card.querySelectorAll('[data-show-fps]').forEach((btn) => {
        btn.addEventListener('click', () => this.callbacks.onChangeGraphics?.({ showFps: btn.dataset.showFps === '1' }));
      });
      this.card.querySelector('#ov-settings-close')?.addEventListener('click', () => this.callbacks.onCloseSettings?.());
      return;
    }

    if (game.status === 'gallery') {
      const initial = GALLERY_ENTRIES[0];
      const listHtml = GALLERY_ENTRIES.map(
        (entry, idx) => `
          <button class="gallery-item-btn ${idx === 0 ? 'active' : ''}" data-model-id="${entry.id}" type="button">
            <span class="gallery-item-emoji">${entry.emoji}</span>
            <span class="gallery-item-name">${entry.name}</span>
          </button>`
      ).join('');

      this.card.innerHTML = `
        <div class="gallery-layout">
          <div class="gallery-stage-col">
            <div class="gallery-stage-wrap">
              <canvas id="gallery-canvas"></canvas>
              <span class="gallery-drag-hint">🔄 Arraste para girar 360°</span>
              <button id="gallery-anim-btn" class="gallery-anim-btn" type="button">🚶 Ver Andando</button>
            </div>
            <div class="gallery-info-bar">
              <div>
                <span id="gallery-cat" class="modal-badge">${initial.category}</span>
                <h2 id="gallery-title">${initial.emoji} ${initial.name}</h2>
                <p id="gallery-desc" class="gallery-desc">${initial.desc}</p>
              </div>
            </div>
          </div>
          <div class="gallery-side-col">
            <div class="gallery-side-head">
              <span class="modal-badge">🎁 Modelos 3D (${GALLERY_ENTRIES.length})</span>
            </div>
            <div class="gallery-list">${listHtml}</div>
            <div class="btn-row">
              <button id="ov-gallery-back" class="btn-secondary">← Voltar ao Menu</button>
            </div>
          </div>
        </div>
      `;

      const canvas = this.card.querySelector('#gallery-canvas');
      const titleEl = this.card.querySelector('#gallery-title');
      const catEl = this.card.querySelector('#gallery-cat');
      const descEl = this.card.querySelector('#gallery-desc');
      const animBtn = this.card.querySelector('#gallery-anim-btn');

      this._disposeGallery();
      const viewer = new GalleryViewer3D(canvas);
      this.galleryViewer = viewer;

      const updateSelection = (modelId) => {
        const entry = viewer.selectModel(modelId);
        if (titleEl) titleEl.textContent = `${entry.emoji} ${entry.name}`;
        if (catEl) catEl.textContent = entry.category;
        if (descEl) descEl.textContent = entry.desc;
        if (animBtn) {
          animBtn.classList.toggle('hidden', !entry.hasAnimToggle);
          animBtn.textContent = '🚶 Ver Andando';
        }
        this.card.querySelectorAll('.gallery-item-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.modelId === entry.id);
        });
      };

      updateSelection(initial.id);
      requestAnimationFrame(() => viewer.resize());

      this.card.querySelectorAll('.gallery-item-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onGallerySelect?.();
          updateSelection(btn.dataset.modelId);
        });
      });

      animBtn?.addEventListener('click', () => {
        const nextWalk = !viewer.elfWalking;
        viewer.setElfWalking(nextWalk);
        animBtn.textContent = nextWalk ? '🧍 Ver Parado' : '🚶 Ver Andando';
      });

      this.card.querySelector('#ov-gallery-back')?.addEventListener('click', () => this.callbacks.onCloseGallery?.());
      return;
    }

    if (game.status === 'credits') {
      const beatCampaign = (game.starsByDay?.[DAYS.length] || 0) > 0;
      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">✨ Sobre o Jogo ✨</span>
          <h2>Oficina do Noel</h2>
        </div>
        <div class="credits-box">
          <div class="credits-row"><span>🎅 Criação & Direção</span><strong>Erick</strong></div>
          <div class="credits-row"><span>🎨 Modelos 3D</span><strong>Tripo 3D + Blender</strong></div>
          <div class="credits-row"><span>🎵 Trilha Natalina</span><strong>Trilha Original (5 faixas)</strong></div>
          <div class="credits-row"><span>⚙️ Motor 3D Web</span><strong>Three.js + Web Audio API</strong></div>
        </div>
        <div class="btn-row">
          <button id="ov-credits-intro" class="btn-secondary">🎬 Ver Abertura</button>
          ${beatCampaign ? `<button id="ov-credits-ending" class="btn-secondary">🏆 Ver Final</button>` : ''}
          <button id="ov-credits-back" class="btn-primary">← Voltar ao Menu</button>
        </div>
      `;
      this.card.querySelector('#ov-credits-intro')?.addEventListener('click', () => this.callbacks.onPreviewIntro?.());
      this.card.querySelector('#ov-credits-ending')?.addEventListener('click', () => this.callbacks.onReplayEnding?.());
      this.card.querySelector('#ov-credits-back')?.addEventListener('click', () => this.callbacks.onCloseCredits?.());
      return;
    }

    if (game.status === 'day_intro') {
      const dayDef = DAYS[game.currentDay - 1];
      const kidsByToy = getKidsForDayOrders(game.currentDay, game.orders);
      const cardsHtml = Object.entries(game.orders)
        .map(([toyId, order]) => {
          const toy = ITEMS[toyId];
          const kidsLabel = formatKidsPossessive(kidsByToy[toyId]);
          const entry = TOY_RECIPE_BOOK.find((e) => e.toyId === toyId);
          const steps = entry ? entry.steps.slice(0, -1) : [];
          const stepsHtml = steps
            .map((step, idx) => {
              if (step.kind === 'plus') {
                return '<span class="recipe-book-arrow">+</span>';
              }
              const arrow =
                idx > 0 && steps[idx - 1].kind !== 'plus'
                  ? '<span class="recipe-book-arrow">→</span>'
                  : '';
              const qtyMatch = step.label?.match(/^(\d+×)\s*/);
              const qtyHtml = qtyMatch ? `<span class="recipe-step-qty">${qtyMatch[1]}</span>` : '';
              if (step.kind === 'station') {
                return `${arrow}<span class="recipe-step-chip briefing-step-icon" title="${step.label}"><span>${step.emoji}</span></span>`;
              }
              return `${arrow}<span class="recipe-step-chip briefing-step-icon" title="${step.label}">${qtyHtml}${renderItemIconHtml(step.id)}</span>`;
            })
            .join('');
          return `<div class="briefing-card briefing-card-with-kids">
            <div class="briefing-card-top">
              <div class="briefing-toy" title="${toy.name}">
                <span class="briefing-qty">${order.target}×</span>
                <span class="recipe-book-toy-badge">${toy.emoji}</span>
              </div>
              <div class="briefing-flow-icons">${stepsHtml}</div>
            </div>
            <div class="briefing-kids-row">
              <span class="briefing-kids">💌 Pedidos ${kidsLabel}</span>
              <button class="briefing-letter-btn" data-letter-toy="${toyId}">✉️ Ver cartas</button>
            </div>
          </div>`;
        })
        .join('');

      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">📦 Turno • Dia ${game.currentDay} de ${DAYS.length}</span>
          <h2>${dayDef.title}</h2>
        </div>
        <p class="overlay-subtitle">${dayDef.subtitle}</p>
        <div class="briefing-orders">${cardsHtml}</div>
        <div class="briefing-meta">
          <span>⏱️ Tempo do turno: <strong>${formatTime(game.dayDuration)}</strong></span>
          <span>🏠 Entregue tudo na <strong>Casa de Entrega</strong></span>
        </div>
        <div class="btn-row">
          <button id="ov-layout-day" class="btn-secondary">📐 Organizar Oficina</button>
          <button id="ov-begin-day" class="btn-primary">▶ Começar Turno!</button>
        </div>
      `;
      this.card.querySelectorAll('.briefing-letter-btn').forEach((btn) => {
        btn.addEventListener('click', () => this.callbacks.onOpenLetters?.(btn.dataset.letterToy));
      });
      this.card.querySelector('#ov-layout-day').addEventListener('click', () => this.callbacks.onOpenLayout?.());
      this.card.querySelector('#ov-begin-day').addEventListener('click', () => this.callbacks.onBeginDay());
      return;
    }

    if (game.status === 'letters') {
      const kidsByToy = getKidsForDayOrders(game.currentDay, game.orders);
      const filterId = game.lettersFilterToyId;
      const toyEntries = Object.entries(game.orders).filter(([toyId]) => !filterId || toyId === filterId);

      const lettersHtml = toyEntries
        .flatMap(([toyId, order]) => {
          const toy = ITEMS[toyId];
          const kids = kidsByToy[toyId] || [];
          return kids.map((kid, idx) => {
            const body = getKidLetterText(toyId, idx);
            const delivered = idx < order.delivered;
            return `<article class="kid-letter-card ${delivered ? 'delivered' : ''}">
              <div class="kid-letter-stamp">${delivered ? '✅ Entregue!' : `${toy.emoji} Polo Norte`}</div>
              <div class="kid-letter-to">Para: Papai Noel 🎅</div>
              <p class="kid-letter-body">"${body}"</p>
              <div class="kid-letter-sign">Com carinho, <strong>${kid.name}</strong> ✨</div>
            </article>`;
          });
        })
        .join('');

      const filterToy = filterId ? ITEMS[filterId] : null;
      const titleText = filterToy ? `Cartinhas — ${filterToy.emoji} ${filterToy.name}` : `Cartinhas do Dia ${game.currentDay}`;
      const showAllBtn =
        filterId && Object.keys(game.orders).length > 1
          ? `<button id="ov-letters-all" class="btn-secondary">📬 Ver todas do dia</button>`
          : '';

      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">✉️ Correio do Polo Norte</span>
          <h2>${titleText}</h2>
        </div>
        <div class="letters-grid">${lettersHtml}</div>
        <div class="btn-row">
          ${showAllBtn}
          <button id="ov-close-letters" class="btn-primary">Voltar</button>
        </div>
      `;
      this.card.querySelector('#ov-letters-all')?.addEventListener('click', () => this.callbacks.onOpenLetters?.(null));
      this.card.querySelector('#ov-close-letters')?.addEventListener('click', () => this.callbacks.onCloseLetters?.());
      return;
    }

    if (game.status === 'recipes') {
      const activeIds = new Set(Object.keys(game.orders));
      const dayEntries =
        activeIds.size > 0
          ? TOY_RECIPE_BOOK.filter((entry) => activeIds.has(entry.toyId))
          : TOY_RECIPE_BOOK.filter((entry) => game.currentDay >= entry.unlockDay);

      const cardsHtml = dayEntries
        .map((entry) => {
          const toy = ITEMS[entry.toyId];
          const steps = entry.steps.slice(0, -1);
          const stepsHtml = steps
            .map((step, idx) => {
              if (step.kind === 'plus') {
                return '<span class="recipe-book-arrow">+</span>';
              }
              const arrow =
                idx > 0 && steps[idx - 1].kind !== 'plus'
                  ? '<span class="recipe-book-arrow">→</span>'
                  : '';
              const qtyMatch = step.label?.match(/^(\d+×)\s*/);
              const qtyHtml = qtyMatch ? `<span class="recipe-step-qty">${qtyMatch[1]}</span>` : '';
              if (step.kind === 'station') {
                return `${arrow}<span class="recipe-step-chip recipe-step-icon" title="${step.label}"><span>${step.emoji}</span></span>`;
              }
              return `${arrow}<span class="recipe-step-chip recipe-step-icon" title="${step.label}">${qtyHtml}${renderItemIconHtml(step.id)}</span>`;
            })
            .join('');
          return `<div class="recipe-book-card recipe-book-compact">
          <div class="recipe-book-row">
            <span class="recipe-book-toy-badge" title="${toy.name}">${toy.emoji}</span>
            <div class="recipe-book-steps">${stepsHtml}</div>
            <span class="recipe-book-value" title="${toy.value} moedas">🪙 ${toy.value}</span>
          </div>
        </div>`;
        })
        .join('');

      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">📖 Dia ${game.currentDay}</span>
          <h2>Receitas de Hoje</h2>
        </div>
        <div class="recipe-book-list">${cardsHtml}</div>
        <div class="btn-row">
          <button id="ov-close-recipes" class="btn-primary">Fechar</button>
        </div>
      `;
      this.card.querySelector('#ov-close-recipes').addEventListener('click', () => this.callbacks.onCloseRecipes());
      return;
    }

    if (game.status === 'paused') {
      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <div class="modal-hero-icon">⏸️</div>
          <span class="modal-badge">Dia ${game.currentDay} • ${DAYS[game.currentDay - 1].title}</span>
          <h2>Oficina Pausada</h2>
        </div>
        <p class="overlay-subtitle">Respire fundo, tome um chocolate quente e volte quando estiver pronto!</p>
        <div class="btn-row">
          <button id="ov-resume" class="btn-primary">▶ Retomar</button>
          <button id="ov-pause-settings" class="btn-secondary">⚙️ Gráficos</button>
          <button id="ov-restart-day" class="btn-secondary">↺ Reiniciar Dia</button>
          <button id="ov-title" class="btn-secondary">🏠 Menu Inicial</button>
        </div>
      `;
      this.card.querySelector('#ov-resume').addEventListener('click', () => this.callbacks.onTogglePause());
      this.card.querySelector('#ov-pause-settings').addEventListener('click', () => this.callbacks.onOpenSettings?.());
      this.card.querySelector('#ov-restart-day').addEventListener('click', () => this.callbacks.onStartDay(game.currentDay));
      this.card.querySelector('#ov-title').addEventListener('click', () => this.callbacks.onGoTitle());
      return;
    }

    if (game.status === 'day_win') {
      const b = game.lastDayBreakdown;
      const starsStr = '⭐'.repeat(b.stars) + '☆'.repeat(3 - b.stars);
      this.card.innerHTML = `
        <div class="win-hero-stage">
          <img class="win-celebration-img" src="./assets/day_win.jpg" alt="Papai Noel, duendes e rena comemorando!" />
          <div class="win-hero-gradient"></div>
          <div class="win-hero-top">
            <span class="modal-badge">🎉 Turno Concluído</span>
            <h2>Dia ${b.day} Finalizado!</h2>
            <div class="stars-row win-stars-overlay">${starsStr}</div>
          </div>
          <div class="win-log-overlay">
            <div class="win-log-row"><span>⏱️ Tempo</span><strong>${Math.ceil(b.timeLeft)}s</strong></div>
            <div class="win-log-row"><span>🎁 Conclusão</span><strong>+${b.completionBonus} 🪙</strong></div>
            <div class="win-log-row"><span>⚡ Velocidade</span><strong>+${b.timeBonus} 🪙</strong></div>
            <div class="win-log-row win-log-total"><span>✨ Total</span><strong>+${b.totalEarned} 🪙</strong></div>
          </div>
        </div>
        <div class="btn-row">
          <button id="ov-shop" class="btn-primary">🛍️ Loja da Oficina (${game.coins} 🪙)</button>
          <button id="ov-next-day" class="btn-secondary">Próximo →</button>
        </div>
      `;
      this.card.querySelector('#ov-shop').addEventListener('click', () => this.callbacks.onOpenShop());
      this.card.querySelector('#ov-next-day').addEventListener('click', () => this.callbacks.onStartDay(game.currentDay + 1));
      return;
    }

    if (game.status === 'day_lose') {
      const kidsByToy = getKidsForDayOrders(game.currentDay, game.orders);
      const missingKids = [];
      for (const [toyId, order] of Object.entries(game.orders || {})) {
        const remaining = Math.max(0, order.target - order.delivered);
        if (remaining > 0) {
          const kids = kidsByToy[toyId] || [];
          missingKids.push(...kids.slice(order.delivered));
        }
      }
      const whoText = formatKidsSubject(missingKids);
      const isPlural = missingKids.length !== 1;
      const msgText = isPlural
        ? `Oh não! O tempo acabou e ${whoText} vão ficar sem seus brinquedos neste Natal... Vamos tentar de novo para não deixar nenhuma criança triste!`
        : `Oh não! O tempo acabou e ${whoText} vai ficar sem seu brinquedo neste Natal... Vamos tentar de novo para salvar o Natal!`;

      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">⏰ Tempo Esgotado • Dia ${game.currentDay}</span>
          <h2>As crianças ficaram sem brinquedos!</h2>
        </div>
        <div class="lose-santa-frame">
          <img class="lose-santa-img" src="./assets/sad_santa.jpg" alt="Papai Noel triste" />
        </div>
        <p class="overlay-subtitle">${msgText}</p>
        <div class="btn-row">
          <button id="ov-retry" class="btn-primary">↺ Tentar Dia ${game.currentDay} Novamente</button>
          <button id="ov-title" class="btn-secondary">🏠 Menu Inicial</button>
        </div>
      `;
      this.card.querySelector('#ov-retry').addEventListener('click', () => this.callbacks.onStartDay(game.currentDay));
      this.card.querySelector('#ov-title').addEventListener('click', () => this.callbacks.onGoTitle());
      return;
    }

    if (game.status === 'shop') {
      const nextDay = Math.min(DAYS.length, game.currentDay + 1);
      const itemsHtml = UPGRADES.map((u) => {
        const lvl = game.upgrades[u.id] || 0;
        const maxed = lvl >= u.maxLevel;
        const cost = game.getUpgradeCost(u.id);
        const canBuy = game.canBuyUpgrade(u.id);
        const lockedDay = u.minCompletedDay && !(game.starsByDay[u.minCompletedDay] > 0);
        let btnText = maxed ? '✓ Nível Máximo' : `Comprar • ${cost} 🪙`;
        if (lockedDay) btnText = `🔒 Complete o Dia ${u.minCompletedDay}`;
        const pipsHtml = Array.from(
          { length: u.maxLevel },
          (_, idx) => `<span class="shop-pip ${idx < lvl ? 'filled' : ''}"></span>`
        ).join('');
        return `<div class="shop-item ${maxed ? 'maxed' : ''}">
          <div>
            <div class="shop-item-head">
              <span>${u.icon} ${u.name}</span>
              <span class="shop-pips" title="Nível ${lvl}/${u.maxLevel}">${pipsHtml}</span>
            </div>
            <p>${u.description}</p>
          </div>
          <button class="shop-buy-btn" data-upgrade="${u.id}" ${!canBuy ? 'disabled' : ''}>${btnText}</button>
        </div>`;
      }).join('');

      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <span class="modal-badge">🛍️ Melhorias da Oficina</span>
          <h2>Loja do Noel</h2>
          <div class="shop-balance-pill">🪙 Saldo: ${game.coins} moedas</div>
        </div>
        <p class="overlay-subtitle">Prepare a equipe para o Dia ${nextDay}: ${DAYS[nextDay - 1].title}</p>
        <div class="shop-grid">${itemsHtml}</div>
        <div class="btn-row">
          <button id="ov-start-next" class="btn-primary">Ver Pedidos do Dia ${nextDay} →</button>
        </div>
      `;
      this.card.querySelectorAll('.shop-buy-btn').forEach((btn) => {
        btn.addEventListener('click', () => this.callbacks.onBuyUpgrade(btn.dataset.upgrade));
      });
      this.card.querySelector('#ov-start-next').addEventListener('click', () => this.callbacks.onStartDay(nextDay));
      return;
    }

    if (game.status === 'campaign_win') {
      const totalStars = Object.values(game.starsByDay).reduce((acc, s) => acc + s, 0);
      this.card.innerHTML = `
        <div class="modal-header-wrap">
          <div class="modal-hero-icon">🎅</div>
          <span class="modal-badge">🏆 Campanha Completa</span>
          <h1>Natal Salvo com Sucesso!</h1>
        </div>
        <p class="overlay-subtitle">
          Você concluiu todos os ${DAYS.length} dias da Oficina do Noel e entregou todos os brinquedos a tempo!
        </p>
        <div class="stars-row">⭐ ${totalStars} / ${DAYS.length * 3}</div>
        <div class="breakdown-box">
          <div class="breakdown-line"><span>🪙 Moedas acumuladas</span><strong>${game.coins} 🪙</strong></div>
          <div class="breakdown-line"><span>🎁 Bônus final do Dia ${DAYS.length}</span><strong>+${game.lastDayBreakdown?.totalEarned || 0} 🪙</strong></div>
        </div>
        <div class="btn-row">
          <button id="ov-replay" class="btn-primary">↺ Jogar Novamente</button>
          <button id="ov-rewatch-ending" class="btn-secondary">🎬 Rever Final</button>
          <button id="ov-last-day" class="btn-secondary">Repetir Dia ${DAYS.length}</button>
        </div>
      `;
      this.card.querySelector('#ov-replay').addEventListener('click', () => this.callbacks.onResetGame());
      this.card.querySelector('#ov-rewatch-ending')?.addEventListener('click', () => this.callbacks.onReplayEnding?.());
      this.card.querySelector('#ov-last-day').addEventListener('click', () => this.callbacks.onStartDay(DAYS.length));
    }
  }
}
