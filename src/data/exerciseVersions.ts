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
}
