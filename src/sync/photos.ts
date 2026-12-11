import type { SupabaseClient } from '@supabase/supabase-js'
import type { Photo } from '../types'

// Photos: the picture goes in the private "photos" bucket as <user>/<id>.jpg, and
// its size and date go in the "photos" table. The generated double exposure isn't
// synced: each device makes (and caches) the same one from the same photos.

const BUCKET = 'photos'
const path = (userId: string, id: string) => `${userId}/${id}.jpg`

export type PhotoInfo = Omit<Photo, 'blob'>

export async function uploadPhoto(client: SupabaseClient, userId: string, photo: Photo): Promise<PhotoInfo> {
  const { blob, ...info } = photo
  const jpeg = new Blob([blob], { type: 'image/jpeg' })
  const { error } = await client.storage.from(BUCKET).upload(path(userId, photo.id), jpeg, { upsert: true, contentType: 'image/jpeg' })
  if (error) throw error
  return info
}

export async function downloadPhoto(client: SupabaseClient, userId: string, info: PhotoInfo): Promise<Photo> {
  const { data, error } = await client.storage.from(BUCKET).download(path(userId, info.id))
  if (error) throw error
  return { ...info, blob: data }
}

export async function removePhotoFile(client: SupabaseClient, userId: string, id: string): Promise<void> {
  const { error } = await client.storage.from(BUCKET).remove([path(userId, id)])
  if (error) throw error
}
