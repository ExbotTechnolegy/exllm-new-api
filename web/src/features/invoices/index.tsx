/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useIsAdmin } from '@/hooks/use-admin'

import { InvoiceOrderPicker } from './components/invoice-order-picker'
import {
  InvoiceRequestDialog,
  RechargeInvoices,
  type ApplicationOrder,
} from './components/recharge-invoices'

export function InvoiceManagement() {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const [pickingOrder, setPickingOrder] = useState(false)
  const [order, setOrder] = useState<ApplicationOrder>()

  return (
    <SectionPageLayout stackActionsOnMobile>
      <SectionPageLayout.Title>
        {t('Invoice management')}
      </SectionPageLayout.Title>
      {!isAdmin && (
        <SectionPageLayout.Actions>
          <Button onClick={() => setPickingOrder(true)}>
            {t('Request invoice')}
          </Button>
        </SectionPageLayout.Actions>
      )}
      <SectionPageLayout.Content>
        {isAdmin ? (
          <Tabs defaultValue='pending'>
            <TabsList>
              <TabsTrigger value='pending'>
                {t('Pending invoice requests')}
              </TabsTrigger>
              <TabsTrigger value='all'>{t('All invoice requests')}</TabsTrigger>
            </TabsList>
            <TabsContent value='pending'>
              <RechargeInvoices isAdmin pendingOnly />
            </TabsContent>
            <TabsContent value='all'>
              <RechargeInvoices isAdmin />
            </TabsContent>
          </Tabs>
        ) : (
          <div className='space-y-3'>
            <h3 className='text-sm font-semibold'>{t('My invoices')}</h3>
            <RechargeInvoices isAdmin={false} />
            {pickingOrder && (
              <InvoiceOrderPicker
                close={() => setPickingOrder(false)}
                onSelect={(selected) => {
                  setPickingOrder(false)
                  setOrder(selected)
                }}
              />
            )}
            {order && (
              <InvoiceRequestDialog
                order={order}
                close={() => setOrder(undefined)}
              />
            )}
          </div>
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
