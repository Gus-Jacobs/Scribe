import React from 'react';
import { CustomTheme } from '../../data/themes';

const CustomThemeCreator = ({ customTheme, onCustomThemeChange }: { customTheme: CustomTheme, onCustomThemeChange: (theme: CustomTheme) => void }) => {
    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                onCustomThemeChange({ ...customTheme, backgroundImage: reader.result as string });
            };
            reader.readAsDataURL(file);
        }
    };

    const clearBackgroundImage = () => {
        onCustomThemeChange({ ...customTheme, backgroundImage: '' });
    };

    return (
        <div className="mt-4">
            <h3 className="text-md font-bold">Custom Theme</h3>
            <div className="grid grid-cols-2 gap-4 mt-2">
                <div className="flex flex-col">
                    <label className="block text-sm font-medium">Background</label>
                    <div className="relative mt-1">
                        <input type="color" value={customTheme.background} onChange={e => onCustomThemeChange({...customTheme, background: e.target.value, backgroundImage: ''})} className="w-full h-10 p-1 border border-gray-300 rounded-md appearance-none" />
                        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                            <span className="w-5 h-5 rounded-full" style={{ backgroundColor: customTheme.background }}></span>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col">
                    <label className="block text-sm font-medium">Text</label>
                    <div className="relative mt-1">
                        <input type="color" value={customTheme.text} onChange={e => onCustomThemeChange({...customTheme, text: e.target.value})} className="w-full h-10 p-1 border border-gray-300 rounded-md appearance-none" />
                        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                            <span className="w-5 h-5 rounded-full" style={{ backgroundColor: customTheme.text }}></span>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col">
                    <label className="block text-sm font-medium">Editor Background</label>
                    <div className="relative mt-1">
                        <input type="color" value={customTheme.editorBackground} onChange={e => onCustomThemeChange({...customTheme, editorBackground: e.target.value})} className="w-full h-10 p-1 border border-gray-300 rounded-md appearance-none" />
                        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                            <span className="w-5 h-5 rounded-full" style={{ backgroundColor: customTheme.editorBackground }}></span>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col">
                    <label className="block text-sm font-medium">Editor Text</label>
                    <div className="relative mt-1">
                        <input type="color" value={customTheme.editorText} onChange={e => onCustomThemeChange({...customTheme, editorText: e.target.value})} className="w-full h-10 p-1 border border-gray-300 rounded-md appearance-none" />
                        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                            <span className="w-5 h-5 rounded-full" style={{ backgroundColor: customTheme.editorText }}></span>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col">
                    <label className="block text-sm font-medium">Toolbar</label>
                    <div className="relative mt-1">
                        <input type="color" value={customTheme.toolbar} onChange={e => onCustomThemeChange({...customTheme, toolbar: e.target.value})} className="w-full h-10 p-1 border border-gray-300 rounded-md appearance-none" />
                        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                            <span className="w-5 h-5 rounded-full" style={{ backgroundColor: customTheme.toolbar }}></span>
                        </div>
                    </div>
                </div>
                <div className="flex flex-col">
                    <label className="block text-sm font-medium">Background Image</label>
                    <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-md">
                        <div className="space-y-1 text-center">
                            <svg className="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48" aria-hidden="true">
                                <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            <div className="flex text-sm text-gray-600">
                                <label htmlFor="file-upload" className="relative cursor-pointer bg-white rounded-md font-medium text-indigo-600 hover:text-indigo-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-indigo-500">
                                    <span>Upload a file</span>
                                    <input id="file-upload" name="file-upload" type="file" className="sr-only" accept="image/*" onChange={handleImageChange} />
                                </label>
                                <p className="pl-1">or drag and drop</p>
                            </div>
                            <p className="text-xs text-gray-500">PNG, JPG, GIF up to 10MB</p>
                        </div>
                    </div>
                    {customTheme.backgroundImage && (
                        <div className="relative w-full h-20 mt-2">
                            <img src={customTheme.backgroundImage} alt="Background Preview" className="w-full h-full object-cover rounded" />
                            <button onClick={clearBackgroundImage} className="absolute top-1 right-1 text-xs bg-red-500 text-white rounded-full p-1">&times;</button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default CustomThemeCreator;
