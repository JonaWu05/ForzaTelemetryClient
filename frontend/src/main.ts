// Vue 應用程式進入點，掛載根元件 App.vue 到 index.html 的 #app 節點
import {createApp} from 'vue'
import App from './App.vue'
import './style.css';
import { applyTheme } from './theme'

applyTheme()
createApp(App).mount('#app')
