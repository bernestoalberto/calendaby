/** A seeded feature label renamed by a later seed. Applied only while the stored label is still `from`. */
export interface FeatureLabelRename {
  id: string
  from: string
  to: string
}
