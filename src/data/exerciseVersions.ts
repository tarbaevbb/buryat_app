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
  u1l4: { version: 3, tasks: ['select:talha', 'spell:huragshan', 'spell:geree', 'scene:hedi', 'build:u1s8'] },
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
  u3l1: {
    version: 2,
    tasks: ['build:u3s6', 'build:self_name', 'scene:ta_khen_nereteibta', 'scene:tanilhan_bayartai'],
  },
  u3l2: {
    version: 3,
    tasks: ['build:self_surname_question', 'build:self_surname', 'scene:omog', 'select:obog', 'scene:khen_obogtoibshi', 'scene:neree_beshegdedeg'],
  },
  u3l3: {
    version: 3,
    tasks: [
      'select:year_on', 'select:year_zhel', 'scene:year_on', 'scene:year_zhel',
      'build:self_new_year', 'build:self_birth_date', 'scene:ta_khezee_turoobta',
      'select:self_age_polite', 'select:self_age_45', 'build:self_age_thirty_two', 'build:u3s7',
      'scene:self_age_45', 'scene:turehen_uderi',
    ],
  },
  u3l4: {
    version: 2,
    tasks: [
      'select:self_ulan_ude', 'build:self_arrival', 'build:u3s10', 'scene:self_ulan_ude', 'scene:self_novosibirsk',
    ],
  },
  u3l5: {
    version: 3,
    tasks: [
      'build:self_review_name', 'scene:obogtoib', 'scene:obog', 'build:self_review_age',
      'build:self_review_arrival', 'scene:self_ulan_ude',
    ],
  },
  u4l1: {
    version: 4,
    tasks: [
      'select:family_parents', 'select:family_relatives', 'build:family_grandma', 'build:family_grandpa',
      'scene:family_parents', 'scene:family_relatives', 'scene:khugshen_aba', 'scene:family_maternal_grandma',
    ],
  },
  u4l2: {
    version: 4,
    tasks: [
      'select:abagai', 'select:abzhaa', 'scene:egeshe', 'build:family_younger_brother', 'build:u4s4', 'build:family_two_sisters', 'scene:family_has_younger',
    ],
  },
  u4l3: {
    version: 2,
    tasks: [
      'select:bule', 'select:family_children', 'scene:family_children_q', 'build:family_children_count',
      'select:family_daughter_q', 'build:family_daughter', 'select:family_brother_q', 'build:family_age',
    ],
  },
  u4l4: {
    version: 2,
    tasks: [
      'select:family_brother_name_q', 'build:family_darma', 'scene:family_sister_name_q', 'build:family_tuyaana',
      'select:family_brother_work_q', 'build:family_work', 'select:family_grandpa_job_q', 'scene:family_grandpa_job',
    ],
  },
  u4l5: {
    version: 2,
    tasks: [
      'build:family_review_grandma', 'build:family_review_sister', 'scene:family_brother_name',
      'scene:family_brother_age', 'scene:family_brother_work',
    ],
  },
  u5l1: {
    version: 3,
    tasks: [
      'select:talhan',
      'build:u5s6', 'build:food_rice', 'build:food_dairy', 'scene:talhan', 'scene:eezgei',
    ],
  },
  u5l2: {
    version: 2,
    tasks: [
      'build:food_without_milk', 'select:food_hot_tea', 'build:u5s7', 'select:food_thirst',
      'select:food_drink_q', 'build:food_cold', 'select:food_eat_q', 'build:food_two',
    ],
  },
  u5l3: {
    version: 2,
    tasks: ['build:food_windows', 'build:food_cup', 'scene:halbaga', 'scene:food_knife', 'build:food_wash'],
  },
  u5l4: {
    version: 2,
    tasks: [
      'select:food_bitter', 'build:food_warm_soup', 'build:u5s9', 'build:u5s8', 'select:food_cooking_q',
      'build:food_cook', 'scene:food_cook_together', 'scene:food_dislike',
    ],
  },
  u5l5: {
    version: 2,
    tasks: [
      'build:food_review_cups', 'scene:food_cold_order', 'scene:food_buuza_order', 'build:u5s10', 'scene:food_like_cooking',
    ],
  },
}
