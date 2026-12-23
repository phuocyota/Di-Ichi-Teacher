import background from '../../assets/images/backgroud_login.png'
import { LoginCard } from '../../components/Login/LoginCard.jsx'

export const LoginPage = () => (
  <main
    className="relative grid min-h-screen place-items-center overflow-hidden bg-brand-navy p-4"
    style={{
      backgroundImage: `url(${background})`,
      backgroundPosition: 'center',
      backgroundSize: 'cover',
    }}
  >
    <div className="absolute inset-0 bg-brand-navy/55" />
    <div className="relative z-10 flex w-full items-center justify-center">
      <LoginCard />
    </div>
  </main>
)
