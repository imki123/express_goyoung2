import { Router } from 'express'
import sheetRouter from './sheet'
import typeRouter from './type'
import userRouter from './user'
import {
  readAccountBookSession,
  requireAccountBookSession,
} from '../../middleware/accountBookMiddleware'

const accountBookRouter = Router()
const urls = {
  root: '/',
  user: '/user',
  sheet: '/sheet',
  type: '/type',
}
accountBookRouter.get(urls.root, (req, res) => {
  res.send(urls)
})
accountBookRouter.use(readAccountBookSession)
accountBookRouter.use(urls.user, userRouter)
accountBookRouter.use(urls.sheet, requireAccountBookSession, sheetRouter)
accountBookRouter.use(urls.type, requireAccountBookSession, typeRouter)

export default accountBookRouter
