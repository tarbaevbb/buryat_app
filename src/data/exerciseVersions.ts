// Номер повышаем только при содержательном обновлении урока.
// Для диалогов ключом служит ID основной реплики, а не её позиция в редакторе.
interface Revision {
  version: number
  tasks: string[]
}

export const exerciseVersions: Partial<Record<string, Revision>> = {
  intro1: { version: 2, tasks: ['select:hain_daa', 'build:u3s1', 'scene:bayarla'] },
  intro2: { version: 2, tasks: ['build:u3s3', 'build:u3s4', 'build:u3s5'] },
  intro3: { version: 2, tasks: ['select:minii_nere', 'build:intro_name_answer', 'scene:minii_nere_sendeme'] },
  intro4: { version: 2, tasks: ['build:intro_polite_name', 'scene:ta_khen_nereteibta'] },
  intro5: {
    version: 2,
    tasks: [
      'scene:sain_baina_greet',
      'scene:minii_nere_sendeme',
      'scene:ta_khen_nereteibta',
      'scene:bayartai',
    ],
  },
  intro6: { version: 2, tasks: ['build:intro_thanks', 'build:intro_news'] },
  u1l1: {
    version: 2,
    tasks: ['spell:hun', 'spell:huen', 'spell:ulen', 'spell:uulen', 'spell:ugluuney_mende'],
  },
  u1l2: { version: 2, tasks: ['spell:sai', 'spell:boro', 'spell:boroo'] },
  u1l3: { version: 2, tasks: ['spell:ulaan', 'spell:nogoon', 'scene:sagaan'] },
  u1l4: { version: 2, tasks: ['spell:huragshan', 'spell:geree', 'scene:hedi', 'build:u1s8'] },
  u1l5: { version: 2, tasks: ['build:u1s5', 'scene:boroo', 'spell:uzeg', 'scene:geree'] },
  u2l1: {
    version: 2,
    tasks: [
      'build:u2s1', 'build:u2_twelve', 'build:u2_seventeen', 'sentence-select:u2_eighteen',
      'scene:arban_durbe', 'scene:yuhen',
    ],
  },
  u2l2: { version: 2, tasks: ['build:u2_twenty_three', 'build:u2s2', 'scene:dala'] },
  u2l3: { version: 2, tasks: ['select:usergelder', 'build:u2s5', 'scene:ugloo', 'scene:d3', 'scene:d6'] },
  u2l4: {
    version: 2,
    tasks: [
      'select:today_question',
      'select:tomorrow_question',
      'select:time_three',
      'select:time_seven',
      'scene:sag_hedy_bolozho_bainab',
      'scene:munuu_naiman_chas',
      'scene:time_three',
    ],
  },
  u2l5: {
    version: 2,
    tasks: ['build:u2_nineteen', 'build:u2_twenty_four', 'build:u2_tomorrow', 'scene:d5', 'scene:time_seven'],
  },
}
