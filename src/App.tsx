import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  onAuthStateChanged, 
  User 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  doc, 
  getDocFromServer, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  onSnapshot,
  setDoc,
  serverTimestamp,
  QueryDocumentSnapshot,
  DocumentData 
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// Error Handling & Operation Types
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Book Interface
interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  coverUrl: string;
  status: 'reading' | 'want_to_read' | 'completed';
  progress: number; // 0 to 100
  currentPage: number;
  totalPages: number;
  rating?: number;
  review?: string;
  notes?: string;
  ownerId: string;
  createdAt?: any;
  updatedAt?: any;
}

const DEFAULT_BOOKS: Omit<Book, 'id' | 'ownerId'>[] = [
  {
    title: "1984",
    author: "George Orwell",
    category: "Ficção",
    coverUrl: "https://lh3.googleusercontent.com/aida-public/AB6AXuCPLRlwnPM0Tqfxf2yIg1zNj4MOBTh3GajKfEcPkM7MWgmvQJ5GOBhe34DlRNFLFe5sIDzdopf-OdyzAEw_0vZ6ei-Gf00sOyrXhtSIGDByrlnQu78Y8EwBGjB9Pp9Q4kdMt1rfGe-p5zmQubW4URK2b-uuNl7Pxmv3ue1x6qXkhIKtaQRa0X-CcrpgAIJ9gip9586CkgzoT3Gp-zaR9N2SfYepNLgjwHcsWXfFNuE",
    status: "reading",
    progress: 45,
    currentPage: 145,
    totalPages: 328,
  },
  {
    title: "O Pequeno Príncipe",
    author: "Antoine de Saint-Exupéry",
    category: "Fantasia",
    coverUrl: "https://lh3.googleusercontent.com/aida-public/AB6AXuDwhCoOEGTitZpqEPpZ4uGmmTX0aC23I1PICrq5kJg_YkFWEzprW9jRjIPDvR0F5o2mlrtwAjHuZQpFY4OJBKEziMg1WAze_T4ta-ccttWLmLGSnTkU8P_JUteNkwVGQ3wM7nAtqWk-Z3wWylOFTF5Am7NCjF5X7vAQwDPvJeXXTnXgbFPr2nfuD9q-AmSmiD2YWgnfz8JDuOzNjMIXlRreB6F7tdvcZIVKeFxHXZg",
    status: "completed",
    progress: 100,
    currentPage: 96,
    totalPages: 96,
    rating: 5,
    review: "Uma obra atemporal sobre amizade e essência."
  },
  {
    title: "Duna",
    author: "Frank Herbert",
    category: "Sci-Fi",
    coverUrl: "https://lh3.googleusercontent.com/aida-public/AB6AXuD1nmcWF8TFQgtZ5qietJKJM99eYn4Ix4cn-zgNWv7XlHL9GkYDnSMy3H4I3aQwjv6fnbG8m_yzFLKFamB9O_xWeHdhFw4-fe5FHM-rEUWHxaQ4SClheEfIvW627Ox1M5FnVrLrDep10WQWgUJ9gjjzelM4eKjLXdhTlcQMR2ZhkPsSavGh8uSiutdNryVs-33oHS67lYc7Oh6YLZW9VklcgKRP-26LCmVSewKTyZQ",
    status: "reading",
    progress: 12,
    currentPage: 82,
    totalPages: 680,
  },
  {
    title: "Orgulho e Preconceito",
    author: "Jane Austen",
    category: "Romance",
    coverUrl: "https://lh3.googleusercontent.com/aida-public/AB6AXuAfT0lDuMrS2kw2Buxov5v8EOHUfH2QYqkmtgZL4xKWZVmNGB3LQXDa7l5rzMaJpTwS5JkXY7QBRPx6kQC1_T_fVvsRKOExw6r4rx2Xdyk8jWyJGoX3TSMVsAo447TN8TUMNMS3DswihDUGJSwxGdzrnKkpwq2RXrMktlT90-RagwMkfCLCpr5VXsv8rs5ujFvHVCkwa5XYzCcVt4j7rtBGM5ZzCPymThlnlg307zE",
    status: "want_to_read",
    progress: 0,
    currentPage: 0,
    totalPages: 416,
  }
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [activeTab, setActiveTab] = useState<'estante' | 'leitura' | 'estatisticas'>('estante');
  const [statusFilter, setStatusFilter] = useState<'all' | 'reading' | 'want_to_read' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAddBookOpen, setIsAddBookOpen] = useState(false);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [updatePageInput, setUpdatePageInput] = useState('');
  const [isTimerActive, setIsTimerActive] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);

  // Connection test
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (err) {
        // Expected if test doc doesn't exist, but checks connection
      }
    }
    testConnection();
  }, []);

  // Auth observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser: User | null) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Fetch books when user is ready
  useEffect(() => {
    if (!authReady || !user) {
      setBooks([]);
      return;
    }

    const path = 'books';
    const q = query(collection(db, path), where('ownerId', '==', user.uid));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items: Book[] = [];
      snapshot.forEach((docSnap: QueryDocumentSnapshot<DocumentData>) => {
        items.push({ id: docSnap.id, ...docSnap.data() } as Book);
      });
      setBooks(items);

      // If user has no books yet, seed default books automatically once
      if (items.length === 0) {
        seedDefaultBooks(user.uid);
      }
    }, (error: unknown) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });

    return () => unsubscribe();
  }, [authReady, user]);

  async function seedDefaultBooks(uid: string) {
    try {
      for (const b of DEFAULT_BOOKS) {
        const newDocRef = doc(collection(db, 'books'));
        await setDoc(newDocRef, {
          ...b,
          id: newDocRef.id,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error("Error seeding default books:", err);
    }
  }

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Login failed", err);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Logout failed", err);
    }
  };

  // Timer effect for reading session
  useEffect(() => {
    let interval: any = null;
    if (isTimerActive) {
      interval = setInterval(() => {
        setTimerSeconds(s => s + 1);
      }, 1000);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isTimerActive]);

  // Filtered books
  const filteredBooks = books.filter(book => {
    const matchesStatus = statusFilter === 'all' || book.status === statusFilter;
    const matchesSearch = book.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          book.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          book.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const currentlyReadingBook = books.find(b => b.status === 'reading') || books[0];

  const handleUpdatePageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentlyReadingBook || !user) return;
    const newPage = parseInt(updatePageInput, 10);
    if (isNaN(newPage) || newPage < 0) return;
    const total = currentlyReadingBook.totalPages || 100;
    const progress = Math.min(100, Math.round((newPage / total) * 100));
    const status = progress >= 100 ? 'completed' : 'reading';

    const path = `books/${currentlyReadingBook.id}`;
    try {
      await updateDoc(doc(db, 'books', currentlyReadingBook.id), {
        currentPage: newPage,
        progress,
        status,
        updatedAt: serverTimestamp()
      });
      setIsUpdateModalOpen(false);
      setUpdatePageInput('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fef7ff]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#fef7ff] flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 candy-shadow border border-[#dcc8e0] space-y-6">
          <div className="w-20 h-20 bg-primary-container rounded-full flex items-center justify-center mx-auto text-on-primary-container">
            <span className="material-symbols-outlined text-4xl font-black">auto_stories</span>
          </div>
          <div>
            <h1 className="text-3xl font-black text-primary tracking-tight">BookTracker</h1>
            <p className="text-sm text-[#604868] mt-2">Sua estante digital inteligente. Acompanhe leituras, metas e estatísticas em um só lugar.</p>
          </div>
          <button 
            onClick={handleGoogleLogin}
            className="w-full py-3.5 px-6 bg-primary text-white rounded-full font-bold text-base candy-shadow hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-3"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            Entrar com Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fef7ff] pb-28 md:pb-12 text-[#2e1a28]">
      {/* TopAppBar */}
      <header className="sticky top-0 z-40 bg-[#fef7ff]/90 backdrop-blur-md border-b border-[#dcc8e0]">
        <div className="flex justify-between items-center w-full px-4 py-3 max-w-7xl mx-auto">
          <div className="flex items-center gap-2">
            <button 
              onClick={() => {}}
              aria-label="Perfil" 
              className="text-[#2e1a28] hover:bg-[#f2e8f2] p-2 rounded-full transition-all duration-200"
              title={user.email || 'Usuário'}
            >
              {user.photoURL ? (
                <img src={user.photoURL} alt="Avatar" className="w-7 h-7 rounded-full object-cover" />
              ) : (
                <span className="material-symbols-outlined">account_circle</span>
              )}
            </button>
            <h1 className="font-headline text-xl font-black text-primary tracking-tight">BookTracker</h1>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              aria-label="Search" 
              className="text-[#2e1a28] hover:bg-[#f2e8f2] p-2 rounded-full transition-all duration-200"
            >
              <span className="material-symbols-outlined">search</span>
            </button>
            <button 
              onClick={() => setIsAddBookOpen(true)}
              aria-label="Adicionar Livro" 
              className="bg-primary text-white px-3.5 py-1.5 rounded-full font-bold text-xs candy-shadow hover:scale-105 transition-all flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-sm">add</span> Novo Livro
            </button>
          </div>
        </div>
        {isSearchOpen && (
          <div className="px-4 pb-3 max-w-7xl mx-auto">
            <input 
              type="text"
              placeholder="Buscar por título, autor ou categoria..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-primary"
              autoFocus
            />
          </div>
        )}
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-8">
        
        {activeTab === 'estante' && (
          <>
            {/* Seção de Leitura Atual */}
            {currentlyReadingBook && (
              <section>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="font-headline text-lg font-bold text-[#2e1a28]">Lendo Agora</h2>
                  <span className="text-xs font-bold text-secondary bg-[#eedcff] px-3 py-1 rounded-full">Em progresso</span>
                </div>
                <div className="bg-[#ffffff] rounded-2xl p-5 candy-shadow border border-[#dcc8e0] flex flex-col md:flex-row gap-6 items-center">
                  <div className="w-32 h-48 rounded-xl overflow-hidden flex-shrink-0 candy-shadow relative bg-[#40c0ee] flex items-center justify-center text-[#00334d] font-black text-2xl">
                    <div 
                      className="absolute inset-0 bg-cover bg-center" 
                      style={{ backgroundImage: `url('${currentlyReadingBook.coverUrl}')` }}
                    />
                  </div>
                  <div className="flex-1 space-y-3 text-center md:text-left w-full">
                    <div>
                      <span className="text-xs font-bold text-primary bg-[#ffd6ee] px-2.5 py-1 rounded-full uppercase tracking-wider">{currentlyReadingBook.category}</span>
                      <h3 className="font-headline text-2xl font-bold text-[#2e1a28] mt-2">{currentlyReadingBook.title}</h3>
                      <p className="text-[#604868] font-medium">{currentlyReadingBook.author}</p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-bold text-[#604868]">
                        <span>Progresso (Pág. {currentlyReadingBook.currentPage || 0} de {currentlyReadingBook.totalPages || 100})</span>
                        <span className="text-primary font-black">{currentlyReadingBook.progress || 0}%</span>
                      </div>
                      <div className="w-full bg-[#f2e8f2] h-3 rounded-full overflow-hidden">
                        <div className="bg-primary h-full rounded-full transition-all duration-500" style={{ width: `${currentlyReadingBook.progress || 0}%` }}></div>
                      </div>
                    </div>
                    <div className="pt-2 flex flex-wrap gap-2 justify-center md:justify-start">
                      <button 
                        onClick={() => setActiveTab('leitura')}
                        className="bg-primary text-white px-5 py-2.5 rounded-full font-bold text-sm candy-shadow hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
                      >
                        <span className="material-symbols-outlined text-sm">play_arrow</span> Continuar Leitura
                      </button>
                      <button 
                        onClick={() => {
                          setSelectedBook(currentlyReadingBook);
                          setUpdatePageInput(String(currentlyReadingBook.currentPage || 0));
                          setIsUpdateModalOpen(true);
                        }}
                        className="bg-[#eedcff] text-[#2e2040] px-4 py-2.5 rounded-full font-bold text-sm hover:bg-secondary hover:text-white transition-all"
                      >
                        Atualizar Página
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Filtros Rápidos */}
            <section>
              <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                <button 
                  onClick={() => setStatusFilter('all')}
                  className={`px-5 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all flex items-center gap-1.5 ${statusFilter === 'all' ? 'bg-primary text-white candy-shadow' : 'bg-[#fbf2fb] text-[#604868] hover:bg-[#f2e8f2]'}`}
                >
                  <span className="material-symbols-outlined text-sm">all_inclusive</span> Todos ({books.length})
                </button>
                <button 
                  onClick={() => setStatusFilter('reading')}
                  className={`px-5 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all ${statusFilter === 'reading' ? 'bg-primary text-white candy-shadow' : 'bg-[#fbf2fb] text-[#604868] hover:bg-[#f2e8f2]'}`}
                >
                  Lendo ({books.filter(b => b.status === 'reading').length})
                </button>
                <button 
                  onClick={() => setStatusFilter('want_to_read')}
                  className={`px-5 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all ${statusFilter === 'want_to_read' ? 'bg-primary text-white candy-shadow' : 'bg-[#fbf2fb] text-[#604868] hover:bg-[#f2e8f2]'}`}
                >
                  Quero Ler ({books.filter(b => b.status === 'want_to_read').length})
                </button>
                <button 
                  onClick={() => setStatusFilter('completed')}
                  className={`px-5 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all ${statusFilter === 'completed' ? 'bg-primary text-white candy-shadow' : 'bg-[#fbf2fb] text-[#604868] hover:bg-[#f2e8f2]'}`}
                >
                  Lidos ({books.filter(b => b.status === 'completed').length})
                </button>
              </div>
            </section>

            {/* Lista de Livros (Estante) */}
            <section className="space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="font-headline text-lg font-bold text-[#2e1a28]">Minha Estante</h2>
                <span className="text-xs text-[#604868] font-medium">{filteredBooks.length} livros encontrados</span>
              </div>
              
              {filteredBooks.length === 0 ? (
                <div className="bg-white rounded-2xl p-8 text-center border border-[#dcc8e0] space-y-3">
                  <span className="material-symbols-outlined text-4xl text-[#907898]">menu_book</span>
                  <p className="text-sm font-medium text-[#604868]">Nenhum livro encontrado nesta categoria.</p>
                  <button 
                    onClick={() => setIsAddBookOpen(true)}
                    className="px-4 py-2 bg-primary text-white rounded-full text-xs font-bold"
                  >
                    Adicionar Primeiro Livro
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredBooks.map((book) => (
                    <div 
                      key={book.id} 
                      onClick={() => {
                        setSelectedBook(book);
                        setUpdatePageInput(String(book.currentPage || 0));
                      }}
                      className="bg-[#ffffff] rounded-2xl p-4 candy-shadow border border-[#dcc8e0] flex gap-4 items-center relative group hover:scale-[1.02] transition-all cursor-pointer"
                    >
                      <div className="w-20 h-28 rounded-lg overflow-hidden flex-shrink-0 shadow-md relative bg-[#f080c0]">
                        <div 
                          className="absolute inset-0 bg-cover bg-center" 
                          style={{ backgroundImage: `url('${book.coverUrl || 'https://images.unsplash.com/photo-1543002588-bfa74002ed7e?auto=format&fit=crop&w=400&q=80'}')` }}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-[10px] font-bold text-primary bg-[#ffd6ee] px-2 py-0.5 rounded-full uppercase">{book.category}</span>
                        <h3 className="font-headline font-bold text-[#2e1a28] truncate mt-1">{book.title}</h3>
                        <p className="text-xs text-[#604868] truncate">{book.author}</p>
                        <div className="mt-3 flex items-center gap-2">
                          {book.status === 'completed' ? (
                            <span className="text-xs font-bold text-[#00334d] bg-[#c8eaff] px-2 py-0.5 rounded-full">Concluído</span>
                          ) : book.status === 'want_to_read' ? (
                            <span className="text-xs font-bold text-secondary bg-[#eedcff] px-2 py-0.5 rounded-full">Quero ler</span>
                          ) : (
                            <>
                              <span className="text-xs font-bold text-secondary bg-[#eedcff] px-2 py-0.5 rounded-full">{book.progress || 0}%</span>
                              <span className="text-xs text-[#604868]">Pág. {book.currentPage || 0}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'leitura' && (
          <div className="space-y-6">
            <div className="bg-white rounded-3xl p-6 candy-shadow border border-[#dcc8e0] text-center space-y-4">
              <span className="material-symbols-outlined text-5xl text-primary animate-pulse">auto_stories</span>
              <h2 className="font-headline text-2xl font-bold text-[#2e1a28]">Sessão de Leitura Ativa</h2>
              <p className="text-sm text-[#604868]">Concentre-se na leitura e registre seu tempo e progresso.</p>
              
              <div className="text-4xl font-mono font-bold text-primary">
                {String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:{String(timerSeconds % 60).padStart(2, '0')}
              </div>

              <div className="flex justify-center gap-3 pt-2">
                <button 
                  onClick={() => setIsTimerActive(!isTimerActive)}
                  className={`px-6 py-3 rounded-full font-bold text-sm text-white candy-shadow transition-all ${isTimerActive ? 'bg-error' : 'bg-primary'}`}
                >
                  {isTimerActive ? 'Pausar Cronômetro' : 'Iniciar Foco'}
                </button>
                <button 
                  onClick={() => {
                    setIsTimerActive(false);
                    setTimerSeconds(0);
                  }}
                  className="px-6 py-3 rounded-full font-bold text-sm bg-[#f2e8f2] text-[#604868] hover:bg-[#dcc8e0]"
                >
                  Zerar
                </button>
              </div>
            </div>

            {currentlyReadingBook && (
              <div className="bg-white rounded-3xl p-6 candy-shadow border border-[#dcc8e0] space-y-4">
                <h3 className="font-headline font-bold text-lg text-[#2e1a28]">Livro em Foco: {currentlyReadingBook.title}</h3>
                <div className="flex gap-4 items-center">
                  <div className="w-16 h-24 rounded-lg overflow-hidden flex-shrink-0 bg-[#f080c0]">
                    <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${currentlyReadingBook.coverUrl}')` }} />
                  </div>
                  <div className="flex-1 space-y-2">
                    <p className="text-sm text-[#604868]">Autor: {currentlyReadingBook.author}</p>
                    <p className="text-sm text-[#604868]">Página atual: {currentlyReadingBook.currentPage} / {currentlyReadingBook.totalPages}</p>
                    <button 
                      onClick={() => {
                        setSelectedBook(currentlyReadingBook);
                        setUpdatePageInput(String(currentlyReadingBook.currentPage || 0));
                        setIsUpdateModalOpen(true);
                      }}
                      className="px-4 py-2 bg-[#eedcff] text-[#2e2040] font-bold text-xs rounded-full hover:bg-secondary hover:text-white"
                    >
                      Atualizar Página Rápida
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'estatisticas' && (
          <div className="space-y-6">
            <h2 className="font-headline text-2xl font-bold text-[#2e1a28]">Estatísticas de Leitura</h2>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl p-5 candy-shadow border border-[#dcc8e0] space-y-1">
                <span className="text-xs text-[#604868] font-medium">Livros Concluídos</span>
                <div className="text-3xl font-black text-primary">
                  {books.filter(b => b.status === 'completed').length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-5 candy-shadow-purple border border-[#dcc8e0] space-y-1">
                <span className="text-xs text-[#604868] font-medium">Lendo Atualmente</span>
                <div className="text-3xl font-black text-secondary">
                  {books.filter(b => b.status === 'reading').length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-5 candy-shadow-blue border border-[#dcc8e0] space-y-1">
                <span className="text-xs text-[#604868] font-medium">Total na Estante</span>
                <div className="text-3xl font-black text-[#0096cc]">
                  {books.length}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 candy-shadow border border-[#dcc8e0] space-y-4">
              <h3 className="font-headline font-bold text-lg text-[#2e1a28]">Meta Anual de Leitura (2026)</h3>
              <div className="space-y-2">
                <div className="flex justify-between text-sm font-bold text-[#604868]">
                  <span>{books.filter(b => b.status === 'completed').length} de 20 livros</span>
                  <span className="text-primary font-black">
                    {Math.round((books.filter(b => b.status === 'completed').length / 20) * 100)}%
                  </span>
                </div>
                <div className="w-full bg-[#f2e8f2] h-4 rounded-full overflow-hidden">
                  <div 
                    className="bg-primary h-full rounded-full transition-all duration-500" 
                    style={{ width: `${Math.min(100, (books.filter(b => b.status === 'completed').length / 20) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* BottomNavBar */}
      <nav className="fixed bottom-0 left-0 w-full z-50 flex justify-around items-center py-2 px-4 bg-white/95 backdrop-blur-md shadow-lg rounded-t-3xl border-t border-[#dcc8e0]">
        <button 
          onClick={() => setActiveTab('estante')}
          className={`flex flex-col items-center justify-center rounded-full px-5 py-1.5 transition-all ${activeTab === 'estante' ? 'bg-[#f080c0] text-[#2e1a28] scale-105' : 'text-[#604868] hover:text-[#2e1a28]'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'estante' ? "'FILL' 1" : "'FILL' 0" }}>book</span>
          <span className="font-label text-xs font-medium">Estante</span>
        </button>
        <button 
          onClick={() => setActiveTab('leitura')}
          className={`flex flex-col items-center justify-center rounded-full px-5 py-1.5 transition-all ${activeTab === 'leitura' ? 'bg-[#f080c0] text-[#2e1a28] scale-105' : 'text-[#604868] hover:text-[#2e1a28]'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'leitura' ? "'FILL' 1" : "'FILL' 0" }}>auto_stories</span>
          <span className="font-label text-xs font-medium">Leitura</span>
        </button>
        <button 
          onClick={() => setActiveTab('estatisticas')}
          className={`flex flex-col items-center justify-center rounded-full px-5 py-1.5 transition-all ${activeTab === 'estatisticas' ? 'bg-[#f080c0] text-[#2e1a28] scale-105' : 'text-[#604868] hover:text-[#2e1a28]'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'estatisticas' ? "'FILL' 1" : "'FILL' 0" }}>bar_chart</span>
          <span className="font-label text-xs font-medium">Estatísticas</span>
        </button>
        <button 
          onClick={handleLogout}
          className="flex flex-col items-center justify-center rounded-full px-4 py-1.5 text-[#604868] hover:text-error"
          title="Sair"
        >
          <span className="material-symbols-outlined">logout</span>
          <span className="font-label text-xs font-medium">Sair</span>
        </button>
      </nav>

      {/* Modal: Update Page Progress */}
      {isUpdateModalOpen && selectedBook && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full candy-shadow space-y-4">
            <h3 className="font-headline font-bold text-lg text-[#2e1a28]">Atualizar Página</h3>
            <p className="text-xs text-[#604868]">Livro: <strong>{selectedBook.title}</strong> (Total: {selectedBook.totalPages || 100} pág.)</p>
            <form onSubmit={handleUpdatePageSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#604868] mb-1">Página Atual</label>
                <input 
                  type="number"
                  min="0"
                  max={selectedBook.totalPages || 1000}
                  value={updatePageInput}
                  onChange={(e) => setUpdatePageInput(e.target.value)}
                  className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-primary"
                  required
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button 
                  type="button" 
                  onClick={() => setIsUpdateModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-bold bg-[#f2e8f2] text-[#604868]"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  className="px-5 py-2 rounded-full text-xs font-bold bg-primary text-white candy-shadow"
                >
                  Salvar Progresso
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Book */}
      {isAddBookOpen && (
        <AddBookModal 
          user={user} 
          onClose={() => setIsAddBookOpen(false)} 
        />
      )}

      {/* Modal: Book Details / Review */}
      {selectedBook && !isUpdateModalOpen && (
        <BookDetailsModal 
          book={selectedBook} 
          onClose={() => setSelectedBook(null)} 
          onOpenUpdate={() => {
            setUpdatePageInput(String(selectedBook.currentPage || 0));
            setIsUpdateModalOpen(true);
          }}
        />
      )}
    </div>
  );
}

function AddBookModal({ user, onClose }: { user: User; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState('Ficção');
  const [totalPages, setTotalPages] = useState('200');
  const [status, setStatus] = useState<'reading' | 'want_to_read' | 'completed'>('want_to_read');
  const [coverUrl, setCoverUrl] = useState('https://images.unsplash.com/photo-1543002588-bfa74002ed7e?auto=format&fit=crop&w=400&q=80');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !author) return;

    const total = parseInt(totalPages, 10) || 200;
    const newBook: Omit<Book, 'id'> = {
      title,
      author,
      category,
      coverUrl,
      status,
      progress: status === 'completed' ? 100 : status === 'reading' ? 10 : 0,
      currentPage: status === 'completed' ? total : status === 'reading' ? Math.round(total * 0.1) : 0,
      totalPages: total,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const path = 'books';
    try {
      const docRef = doc(collection(db, 'books'));
      await setDoc(docRef, { ...newBook, id: docRef.id });
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full candy-shadow space-y-4 max-h-[90vh] overflow-y-auto">
        <h3 className="font-headline font-bold text-xl text-[#2e1a28]">Adicionar Novo Livro</h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#604868] mb-1">Título</label>
            <input 
              type="text" 
              value={title} 
              onChange={e => setTitle(e.target.value)} 
              className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-primary"
              required 
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#604868] mb-1">Autor</label>
            <input 
              type="text" 
              value={author} 
              onChange={e => setAuthor(e.target.value)} 
              className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-primary"
              required 
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#604868] mb-1">Categoria</label>
              <select 
                value={category} 
                onChange={e => setCategory(e.target.value)}
                className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
              >
                <option value="Ficção">Ficção</option>
                <option value="Fantasia">Fantasia</option>
                <option value="Sci-Fi">Sci-Fi</option>
                <option value="Romance">Romance</option>
                <option value="Desenvolvimento">Desenvolvimento</option>
                <option value="Biografia">Biografia</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#604868] mb-1">Total de Páginas</label>
              <input 
                type="number" 
                value={totalPages} 
                onChange={e => setTotalPages(e.target.value)} 
                className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-primary"
                required 
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#604868] mb-1">Status Inicial</label>
            <select 
              value={status} 
              onChange={e => setStatus(e.target.value as any)}
              className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
            >
              <option value="want_to_read">Quero Ler</option>
              <option value="reading">Lendo</option>
              <option value="completed">Concluído</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#604868] mb-1">URL da Capa (Opcional)</label>
            <input 
              type="text" 
              value={coverUrl} 
              onChange={e => setCoverUrl(e.target.value)} 
              className="w-full bg-[#f8eef8] border border-[#dcc8e0] rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div className="flex gap-2 justify-end pt-3">
            <button 
              type="button" 
              onClick={onClose}
              className="px-4 py-2 rounded-full text-xs font-bold bg-[#f2e8f2] text-[#604868]"
            >
              Cancelar
            </button>
            <button 
              type="submit" 
              className="px-5 py-2 rounded-full text-xs font-bold bg-primary text-white candy-shadow"
            >
              Adicionar à Estante
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BookDetailsModal({ book, onClose, onOpenUpdate }: { book: Book; onClose: () => void; onOpenUpdate: () => void }) {
  const handleDelete = async () => {
    if (!confirm('Deseja realmente remover este livro da estante?')) return;
    const path = `books/${book.id}`;
    try {
      await deleteDoc(doc(db, 'books', book.id));
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full candy-shadow space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex gap-4 items-start">
          <div className="w-24 h-36 rounded-xl overflow-hidden flex-shrink-0 bg-[#f080c0]">
            <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${book.coverUrl}')` }} />
          </div>
          <div className="flex-1 space-y-2">
            <span className="text-xs font-bold text-primary bg-[#ffd6ee] px-2 py-0.5 rounded-full uppercase">{book.category}</span>
            <h3 className="font-headline font-bold text-xl text-[#2e1a28] mt-1">{book.title}</h3>
            <p className="text-xs text-[#604868]">{book.author}</p>
            <div className="pt-1">
              <span className="text-xs font-bold text-secondary bg-[#eedcff] px-2.5 py-1 rounded-full">
                {book.status === 'completed' ? 'Concluído' : book.status === 'want_to_read' ? 'Quero Ler' : `Lendo (${book.progress || 0}%)`}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2 text-sm text-[#604868] border-t border-[#f2e8f2] pt-3">
          <div className="flex justify-between">
            <span>Página atual:</span>
            <span className="font-bold text-[#2e1a28]">{book.currentPage || 0} / {book.totalPages || 100}</span>
          </div>
          {book.review && (
            <div>
              <span className="block font-bold text-[#2e1a28] mb-1">Avaliação / Resenha:</span>
              <p className="bg-[#f8eef8] p-3 rounded-xl text-xs">{book.review}</p>
            </div>
          )}
        </div>

        <div className="flex gap-2 justify-between pt-2">
          <button 
            onClick={handleDelete}
            className="px-4 py-2 rounded-full text-xs font-bold bg-[#ffe8e8] text-[#9b1c1c] hover:bg-[#e53e3e] hover:text-white transition-all"
          >
            Excluir
          </button>
          <div className="flex gap-2">
            <button 
              onClick={() => { onClose(); onOpenUpdate(); }}
              className="px-4 py-2 rounded-full text-xs font-bold bg-[#eedcff] text-[#2e2040]"
            >
              Atualizar Progresso
            </button>
            <button 
              onClick={onClose}
              className="px-4 py-2 rounded-full text-xs font-bold bg-primary text-white"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
