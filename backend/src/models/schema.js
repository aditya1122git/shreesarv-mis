import mongoose from 'mongoose';
export { mongoose };
export const {
  Schema
} = mongoose;
export const oid = Schema.Types.ObjectId;
export const opts = {
  timestamps: true,
  strict: 'throw'
};
