// Configure a private copy of the FNA SDL backend for this recorder only.
// No changes to Terraria, tModLoader, the Steam installation or system UI.
using Mono.Cecil;
using Mono.Cecil.Cil;
using System.Security.Cryptography;

internal static class CaptureBackend
{
    private static void Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "resolve")
        {
            Console.WriteLine(System.Reflection.Assembly.Load("FNA").Location);
            return;
        }
        if (args.Length != 2) throw new ArgumentException("Expected source and output");
        Configure(args[0], args[1]);
    }

    // Only this exact renderer version is supported. Its CreateWindow starts
    // with SDL_WINDOW_HIDDEN. RegisterGame must leave it that way.
    private static void Configure(string source, string destination)
    {
        const string supported = "2492E30A5A5C9ECA69CE22554D82E3848B469FAADCBE541EFBAABFA275DE1709";
        if (Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(source))) != supported)
            throw new InvalidDataException("Unsupported FNA build. Use headless mode.");
        using var lib = ModuleDefinition.ReadModule(source);
        var platform = lib.GetType("Microsoft.Xna.Framework.SDL2_FNAPlatform");
        var sdl = lib.GetType("SDL2.SDL");
        var keepHidden = sdl.Methods.Single(m => m.Name == "SDL_HideWindow" && m.Parameters.Count == 1);
        foreach (var (method, call) in new[] { ("RegisterGame","SDL_ShowWindow"), ("ApplyWindowChanges","SDL_RestoreWindow") })
        {
            var fn = platform.Methods.Single(m => m.Name == method);
            var instruction = fn.Body.Instructions.Single(i => i.OpCode == OpCodes.Call &&
                i.Operand is MethodReference r && r.Name == call && r.DeclaringType.FullName == sdl.FullName &&
                r.ReturnType.FullName == keepHidden.ReturnType.FullName && r.Parameters.Count == 1 &&
                r.Parameters[0].ParameterType.FullName == keepHidden.Parameters[0].ParameterType.FullName);
            instruction.Operand = keepHidden;
        }
        // There is no interactive operator in offscreen mode. Send diagnostics
        // to client.log, and report a failed dialog (never accept a prompt).
        foreach (string name in new[] { "SDL_ShowSimpleMessageBox", "SDL_ShowMessageBox" })
        {
            var fn = sdl.Methods.Single(m => m.Name == name && m.HasBody);
            fn.Body = new MethodBody(fn);
            var il = fn.Body.GetILProcessor();
            if (name == "SDL_ShowMessageBox")
            {
                il.Emit(OpCodes.Ldarg_1);
                il.Emit(OpCodes.Ldc_I4_M1);
                il.Emit(OpCodes.Stind_I4);
                il.Emit(OpCodes.Ldstr, "[OpenTAS] Dialog unavailable on offscreen renderer");
            }
            else il.Emit(OpCodes.Ldarg_2);
            il.Emit(OpCodes.Call, lib.ImportReference(typeof(Console).GetMethod("WriteLine", new[] { typeof(string) })));
            il.Emit(OpCodes.Ldc_I4_M1);
            il.Emit(OpCodes.Ret);
        }
        using var stream = new FileStream(destination, FileMode.CreateNew, FileAccess.Write);
        lib.Write(stream);
    }
}
