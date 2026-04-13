import { db, handleFirestoreError, OperationType } from '../firebase';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { SavedDoc } from '../types';

export const saveDocToFirestore = async (docData: SavedDoc) => {
  if (!docData.uid) return;
  const docPath = `users/${docData.uid}/savedDocs/${docData.id}`;
  try {
    await setDoc(doc(db, docPath), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
};

export const deleteDocFromFirestore = async (docId: string, uid: string) => {
  const docPath = `users/${uid}/savedDocs/${docId}`;
  try {
    await deleteDoc(doc(db, docPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
};

export const addToLibrary = async (ref: any, uid: string) => {
  const refPath = `users/${uid}/library/${ref.id}`;
  try {
    await setDoc(doc(db, refPath), { ...ref, uid });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, refPath);
  }
};

export const removeFromLibrary = async (id: string, uid: string) => {
  const refPath = `users/${uid}/library/${id}`;
  try {
    await deleteDoc(doc(db, refPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, refPath);
  }
};
