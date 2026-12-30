// Isolate the server render. The UI library selects its DOM hooks at import time.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import OrdersPage from '@/app/dashboard/orders/page'

process.stdout.write(renderToStaticMarkup(createElement(OrdersPage)))
