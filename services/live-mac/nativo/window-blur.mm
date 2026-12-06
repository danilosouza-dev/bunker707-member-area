// Trazido do Clacut (native/window-blur.mm, commit 3283423), sem mudancas no codigo. No Live Bunker707 vira
// out/desfoque.node (build.sh), vai nos recursos do aplicativo e e carregado por desenho/veu.js.
//
// Desfoque de verdade atrás de uma janela (macOS), para o véu das cenas.
//
// O "vidro fosco" que o Electron oferece (vibrancy) tem força fixa e põe um tom
// acinzentado por cima do que desfoca. O servidor de janelas do macOS também
// sabe desfocar o que está atrás de uma janela sem mudar as cores e com raio
// regulável, mas só por uma função que a Apple não documenta (a mesma que os
// terminais com fundo desfocado usam). Este módulo só faz essa chamada.
//
// Vira native/bin/clacut-window-blur.node (ver scripts/build-native.js) e é
// carregado por main/scene-veil.js, que volta ao vidro fosco se ele faltar.

#import <Cocoa/Cocoa.h>
#include <cstddef>
#include <cstdint>

// Node-API: a interface estável entre o Node/Electron e módulos nativos.
// Declarada aqui, só com o que este arquivo usa, para a compilação não depender
// de onde ficam os cabeçalhos do Node em cada máquina.
typedef struct napi_env__* napi_env;
typedef struct napi_value__* napi_value;
typedef struct napi_callback_info__* napi_callback_info;
typedef int napi_status;  // 0 = deu certo
typedef napi_value (*napi_callback)(napi_env env, napi_callback_info info);

extern "C" {
napi_status napi_get_cb_info(napi_env env, napi_callback_info info, size_t* argc, napi_value* argv,
                             napi_value* this_arg, void** data);
napi_status napi_get_buffer_info(napi_env env, napi_value value, void** data, size_t* length);
napi_status napi_get_value_int32(napi_env env, napi_value value, int32_t* result);
napi_status napi_get_boolean(napi_env env, bool value, napi_value* result);
napi_status napi_create_function(napi_env env, const char* name, size_t length, napi_callback callback,
                                 void* data, napi_value* result);
napi_status napi_set_named_property(napi_env env, napi_value object, const char* name, napi_value value);

// Servidor de janelas do macOS (não documentado).
typedef int CGSConnectionID;
CGSConnectionID CGSMainConnectionID(void);
int CGSSetWindowBackgroundBlurRadius(CGSConnectionID connection, NSInteger windowNumber, int radius);
}

// setBlur(handle, radius): handle é o que BrowserWindow.getNativeWindowHandle()
// devolve (um ponteiro para a NSView da janela); radius 0 tira o desfoque.
// Devolve true quando o sistema aceitou.
static napi_value SetBlur(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2] = {nullptr, nullptr};
  void* data = nullptr;
  size_t length = 0;
  int32_t radius = 0;
  bool ok = false;

  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) == 0 && argc == 2 &&
      napi_get_buffer_info(env, argv[0], &data, &length) == 0 && data && length >= sizeof(void*) &&
      napi_get_value_int32(env, argv[1], &radius) == 0) {
    NSView* view = (__bridge NSView*)(*(void**)data);
    NSWindow* window = [view window];
    if (window) {
      if (radius < 0) radius = 0;
      ok = CGSSetWindowBackgroundBlurRadius(CGSMainConnectionID(), [window windowNumber], radius) == 0;
    }
  }

  napi_value result = nullptr;
  napi_get_boolean(env, ok, &result);
  return result;
}

// O Node procura esta função pelo nome ao carregar o módulo.
extern "C" __attribute__((visibility("default")))
napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  napi_value fn = nullptr;
  if (napi_create_function(env, "setBlur", SIZE_MAX, SetBlur, nullptr, &fn) == 0) {
    napi_set_named_property(env, exports, "setBlur", fn);
  }
  return exports;
}
