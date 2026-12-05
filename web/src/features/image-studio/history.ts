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
export type StudioImage = {
  id: string
  userId: number
  created: number
  prompt: string
  blob: Blob
}

const historyLimit = 8

// Keep at most eight images across all accounts on this browser.
export function localImages(
  userId: number,
  newImage?: StudioImage
): Promise<StudioImage[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('exai-image-studio', 1)
    open.onupgradeneeded = () => {
      const images = open.result.createObjectStore('images', {
        keyPath: ['userId', 'id'],
      })
      images.createIndex('created', 'created')
      images.createIndex('user', 'userId')
    }
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new Error('Image history is busy'))
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('images', newImage ? 'readwrite' : 'readonly')
      const store = tx.objectStore('images')
      let result: StudioImage[] = []
      const read = () => {
        const request = store.index('user').getAll(userId)
        request.onsuccess = () => {
          result = (request.result as StudioImage[]).sort(
            (a, b) => b.created - a.created
          )
        }
      }
      tx.oncomplete = () => {
        db.close()
        resolve(result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
      if (!newImage) {
        read()
        return
      }
      store.put(newImage)
      const keys = store.index('created').getAllKeys()
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -historyLimit)) store.delete(key)
        read()
      }
    }
  })
}
