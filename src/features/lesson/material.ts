import { createContext } from 'react'
import { course } from '../../data/course'

/** В предпросмотре читаем объяснения и записи из открытого черновика. */
export const Material = createContext(course)
