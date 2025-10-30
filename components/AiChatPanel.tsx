
import React, { useState, useRef, useEffect } from 'react';
import type { SceneObject, RoomDimensions } from './ThreeScene';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';

// Since Three.js is loaded from a CDN, we need to declare it to TypeScript
declare const THREE: any;

interface ChatMessage {
    role: 'user' | 'model' | 'system' | 'tool';
    text?: string;
    parts?: any;
}

interface AiChatPanelProps {
    isVisible: boolean;
    objects: SceneObject[];
    setObjects: React.Dispatch<React.SetStateAction<SceneObject[]>>;
    roomDimensions: RoomDimensions;
    setRoomDimensions: React.Dispatch<React.SetStateAction<RoomDimensions>>;
    cameraAngleRef: React.RefObject<number>;
}

const AiChatPanel: React.FC<AiChatPanelProps> = ({ isVisible, objects, setObjects, roomDimensions, setRoomDimensions, cameraAngleRef }) => {
    const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
        { role: 'model', text: 'Здравствуйте! Я ваш ИИ-помощник по дизайну. Что бы вы хотели изменить в комнате?' }
    ]);
    const [userInput, setUserInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const chatContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [chatHistory]);

    const handleSendMessage = async () => {
        if (!userInput.trim() || isLoading) return;

        const newUserMessage: ChatMessage = { role: 'user', text: userInput };
        const currentChat = [...chatHistory, newUserMessage];
        setChatHistory(currentChat);
        setUserInput('');
        setIsLoading(true);

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

            const addObjectFunctionDeclaration: FunctionDeclaration = {
                name: 'addObject',
                parameters: {
                    type: Type.OBJECT,
                    description: 'Adds a new object (door, window, wall, sphere, or opening) to the scene.',
                    properties: {
                        type: { type: Type.STRING, description: 'The type of object to add', enum: ['door', 'window', 'wall', 'sphere', 'opening'] },
                        positionX: { type: Type.NUMBER, description: 'The X coordinate of the object\'s position.' },
                        positionY: { type: Type.NUMBER, description: 'The Y coordinate of the object\'s position.' },
                        positionZ: { type: Type.NUMBER, description: 'The Z coordinate of the object\'s position.' },
                        width: { type: Type.NUMBER, description: 'The width (or diameter for a sphere) of the object in meters.' },
                        height: { type: Type.NUMBER, description: 'The height of the object in meters.' },
                        depth: { type: Type.NUMBER, description: 'The depth (thickness) of the object in meters.' },
                        rotationY: { type: Type.NUMBER, description: 'The rotation around the Y axis in degrees.' },
                        color: { type: Type.STRING, description: 'The color of the sphere as a hex string (e.g., "#ff0000").' },
                    },
                    required: ['type'],
                },
            };
            
            const removeObjectFunctionDeclaration: FunctionDeclaration = {
                name: 'removeObject',
                parameters: {
                    type: Type.OBJECT,
                    description: 'Removes an object from the scene based on its ID.',
                    properties: {
                        objectId: { type: Type.STRING, description: 'The ID of the object to remove.' },
                    },
                    required: ['objectId'],
                },
            };
            
            const updateRoomDimensionsFunctionDeclaration: FunctionDeclaration = {
                name: 'updateRoomDimensions',
                parameters: {
                    type: Type.OBJECT,
                    description: 'Updates the interior dimensions of the room.',
                    properties: {
                        width: { type: Type.NUMBER, description: 'The new width of the room.' },
                        height: { type: Type.NUMBER, description: 'The new height of the room.' },
                        depth: { type: Type.NUMBER, description: 'The new depth (length) of the room.' },
                    },
                },
            };
            
            const updateObjectFunctionDeclaration: FunctionDeclaration = {
                name: 'updateObject',
                parameters: {
                    type: Type.OBJECT,
                    description: 'Updates the position, rotation, dimensions, or type of an existing object.',
                    properties: {
                        objectId: { type: Type.STRING, description: 'The ID of the object to update.' },
                        type: { type: Type.STRING, description: "The new type of the object. Can be used to change a door to an 'opening'.", enum: ['door', 'window', 'wall', 'sphere', 'opening'] },
                        positionX: { type: Type.NUMBER, description: 'The new X coordinate.' },
                        positionY: { type: Type.NUMBER, description: 'The new Y coordinate.' },
                        positionZ: { type: Type.NUMBER, description: 'The new Z coordinate.' },
                        rotationY: { type: Type.NUMBER, description: 'The new Y rotation in degrees.' },
                        width: { type: Type.NUMBER, description: 'The new width (or diameter for a sphere) in meters.' },
                        height: { type: Type.NUMBER, description: 'The new height in meters.' },
                        depth: { type: Type.NUMBER, description: 'The new depth (thickness) in meters.' },
                        color: { type: Type.STRING, description: 'The new color of a sphere as a hex string (e.g., "#00ff00").' },
                    },
                    required: ['objectId'],
                },
            };


            const replacer = (key: string, value: any) => {
                if (value instanceof THREE.Euler || value instanceof THREE.Vector3) {
                    return JSON.parse(JSON.stringify(value));
                }
                return value;
            };
            
            const currentCameraAngle = cameraAngleRef.current ?? 0;

            const sceneState = `
                Текущие внутренние размеры комнаты: ${JSON.stringify(roomDimensions)}
                Текущие объекты: ${JSON.stringify(objects, replacer)}
                Пользователь смотрит в направлении: ${currentCameraAngle.toFixed(0)} градусов.
            `;
            
            const systemInstruction = `Вы — полезный ИИ-ассистент для приложения по 3D-дизайну комнат. Ваша задача — вызывать функции для изменения сцены по командам пользователя.

**Контекст сцены:**
- Начало координат (0,0,0) находится в центре пола комнаты.
- roomDimensions описывают **внутреннее** пространство.
- **Направления:** Север (N) = 0°, Восток (E) = 90°, Юг (S) = 180°, Запад (W) = 270°.
- Ось +Z направлена на ЮГ, ось -Z на СЕВЕР. Ось +X на ВОСТОК, ось -X на ЗАПАД.
- Северная стена находится у z = -глубина/2, Южная у z = +глубина/2, Западная у x = -ширина/2, Восточная у x = +ширина/2.
- **Новое: Модели объектов:**
- Окна и двери теперь являются реалистичными 3D-моделями с рамами и стеклом/полотном. Они имеют собственную толщину (параметр 'depth').
- Ваша задача — правильно расположить их **внутри** толщины несущих стен, а не просто на поверхности. Например, для северной стены (z = -глубина/2), позиция Z окна должна быть такой же.
- Чтобы создать простой проем без двери, используйте тип 'opening' или попросите изменить существующую дверь на 'opening'. Объект 'opening' невидим, но создает дыру в стене.
- Приложение автоматически создаст проем в стене для двери, окна или проема.
- Вы также можете добавлять декоративные шары ('sphere') и менять их цвет.
- **ВАЖНО:** Когда пользователь говорит "слева", "справа", "передо мной", "позади меня", вы должны использовать его текущий угол обзора, чтобы определить, о какой стене или области идет речь.
- Когда пользователь просит "проход", создавайте объект типа "opening" или "door" с большой шириной (например, 2м) и высотой, близкой к высоте комнаты (например, 2.1м или 2.2м).

**Общие правила вызова функций:**
1.  **addObject:**
    - Для создания проема без двери используйте тип 'opening'.
    - **Позиционирование и вращение:**
        - Объекты на Северной (z=-) или Южной (z=+) стене должны иметь \`rotationY = 0\`.
        - Объекты на Западной (x=-) или Восточной (x=+) стене должны иметь \`rotationY = 90\`.
        - \`position\` объекта - это его центр. Убедитесь, что \`position.z\` для Северной/Южной стены и \`position.x\` для Западной/Восточной стены соответствуют положению стены.
    - Для внутренних стен ('wall') используйте толщину ('depth') 0.1м. Высота стены ('height') должна соответствовать высоте комнаты.
    - Для дверей ('door') и проемов ('opening') их центр по Y (positionY) должен быть рассчитан так, чтобы они стояли на полу: -(высота_комнаты/2) + (высота_объекта/2).
    - Для окон ('window') их центр по Y (positionY) по умолчанию 0 (центр стены).
    - Для шаров ('sphere') их центр по Y (positionY) должен быть рассчитан так, чтобы шар лежал на полу: -(высота_комнаты/2) + (диаметр_шара/2). Для шара width, height, и depth равны его диаметру.
2.  **removeObject / updateObject:**
    - Используйте \`updateObject\` с параметром \`type: 'opening'\`, чтобы заменить дверь или окно на пустой проем.
    - Если пользователь хочет удалить или изменить объект и в сцене есть только ОДИН такой объект, смело выполняйте действие для него.
    - Если объектов, подходящих под описание, НЕСКОЛЬКО, попросите пользователя уточнить ID.
3.  **Ответ пользователю:** После вызова функций всегда генерируйте краткий, но информативный ответ, подтверждающий, что именно вы сделали.
4.  **Общие вопросы:** Если пользователь задает общий вопрос, не связанный с изменением сцены, отвечайте на него кратко и по делу.`;

            const historyContents = currentChat
                .filter(msg => msg.role === 'user' || msg.role === 'model')
                .map((msg, index) => {
                    if (msg.role === 'user' && index === currentChat.length - 1) {
                        const userPromptWithContext = `Вот текущее состояние сцены для контекста:\n${sceneState}\n\nА вот мой запрос: ${msg.text}`;
                        return { role: 'user', parts: [{ text: userPromptWithContext }] };
                    }
                    return { role: msg.role, parts: [{ text: msg.text }] };
                });

            // Step 1: Send user prompt and tools to the model
            const response1 = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: historyContents,
                config: {
                    systemInstruction: systemInstruction,
                    tools: [{ functionDeclarations: [addObjectFunctionDeclaration, removeObjectFunctionDeclaration, updateRoomDimensionsFunctionDeclaration, updateObjectFunctionDeclaration] }],
                }
            });
            
            let finalModelResponseText = '';
            const modelResponseContent = response1.candidates?.[0]?.content;
            
            if (!modelResponseContent) {
                 throw new Error("Model did not return valid content.");
            }

            // Step 2: Check for function calls and execute them
            if (response1.functionCalls && response1.functionCalls.length > 0) {
                const functionCallResults: any[] = [];
                
                for (const fc of response1.functionCalls) {
                    let resultMessage = "Действие успешно выполнено.";
                    if (fc.name === 'addObject') {
                        const { type, positionX, positionY, positionZ, width, height, depth, rotationY, color } = fc.args;
                        const objectType = type as SceneObject['type'];
                        const isDoorOrOpening = objectType === 'door' || objectType === 'opening';
                        const isWall = objectType === 'wall';
                        const isSphere = objectType === 'sphere';
                        
                        const newObject: SceneObject = {
                            id: `obj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                            type: objectType,
                            position: new THREE.Vector3(positionX as number ?? 0, positionY as number ?? 0, positionZ as number ?? 0),
                            rotation: new THREE.Euler(0, THREE.MathUtils.degToRad(rotationY as number ?? 0), 0),
                            dimensions: {
                                width: width as number ?? (isDoorOrOpening ? 0.9 : (isWall ? 2 : (isSphere ? 0.5 : 1.5))),
                                height: height as number ?? (isDoorOrOpening ? 2.0 : (isWall ? Math.max(1, parseFloat(roomDimensions.height) || 0) : (isSphere ? 0.5 : 1.0))),
                                depth: depth as number ?? (isWall ? 0.1 : (isSphere ? 0.5 : 0.15)),
                            },
                            color: isSphere ? (color as string ?? '#ffff00') : undefined
                        };
                        setObjects(prev => [...prev, newObject]);
                        resultMessage = `Объект ${newObject.id} типа ${objectType} был успешно добавлен.`;
                    } else if (fc.name === 'removeObject') {
                        const { objectId } = fc.args;
                        setObjects(prev => prev.filter(obj => obj.id !== (objectId as string)));
                        resultMessage = `Объект ${objectId as string} был удален.`;
                    } else if (fc.name === 'updateRoomDimensions') {
                        const { width, height, depth } = fc.args;
                        const newDimensions: RoomDimensions = {
                            width: (width as number | undefined)?.toString() ?? roomDimensions.width,
                            height: (height as number | undefined)?.toString() ?? roomDimensions.height,
                            depth: (depth as number | undefined)?.toString() ?? roomDimensions.depth,
                        };
                        setRoomDimensions(newDimensions);
                        resultMessage = 'Размеры комнаты обновлены.';
                    } else if (fc.name === 'updateObject') {
                        const { objectId, type, positionX, positionY, positionZ, rotationY, width, height, depth, color } = fc.args;
                        const id = objectId as string;

                        setObjects(prev => prev.map(obj => {
                            if (obj.id === id) {
                                const newPosition = obj.position.clone();
                                if (typeof positionX === 'number') newPosition.x = positionX;
                                if (typeof positionY === 'number') newPosition.y = positionY;
                                if (typeof positionZ === 'number') newPosition.z = positionZ;
                    
                                const newRotation = obj.rotation.clone();
                                if (typeof rotationY === 'number') {
                                    newRotation.y = THREE.MathUtils.degToRad(rotationY as number);
                                }
                                
                                const newDimensions = { ...obj.dimensions };
                                if (typeof width === 'number') newDimensions.width = width;
                                if (typeof height === 'number') newDimensions.height = height;
                                if (typeof depth === 'number') newDimensions.depth = depth;

                                const newColor = (typeof color === 'string') ? color : obj.color;
                                const newType = (typeof type === 'string') ? (type as SceneObject['type']) : obj.type;

                                return { ...obj, type: newType, position: newPosition, rotation: newRotation, dimensions: newDimensions, color: newColor };
                            }
                            return obj;
                        }));
                        resultMessage = `Объект ${id} был обновлен.`;
                    }
                     functionCallResults.push({ functionResponse: { name: fc.name, response: { result: resultMessage } } });
                }

                // Step 3: Send function call results back to the model to get a natural language response
                const response2 = await ai.models.generateContent({
                    model: 'gemini-2.5-flash',
                    contents: [
                        ...historyContents,
                        modelResponseContent, // Pass the original model response with function calls
                        { role: 'tool', parts: functionCallResults },
                    ],
                    config: {
                        systemInstruction: systemInstruction,
                    }
                });

                finalModelResponseText = response2.text || "Действия выполнены.";
            } else {
                 finalModelResponseText = response1.text || "Я не смог обработать ваш запрос.";
            }

            setChatHistory(prev => [...prev, { role: 'model', text: finalModelResponseText }]);

        } catch (error) {
            console.error("Error calling Gemini API:", error, JSON.stringify(error));
            const errorMessage = { role: 'model' as const, text: `Произошла ошибка при обращении к ИИ. Пожалуйста, проверьте консоль,Error \n "${error}"` };
            setChatHistory(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };
    
    if (!isVisible) return null;

    return (
        <div 
          className="absolute top-16 left-4 h-[calc(100vh-10rem)] w-96 bg-gray-900 bg-opacity-80 text-white p-4 flex flex-col pointer-events-auto transition-transform duration-300 ease-in-out z-10 rounded-lg"
          style={{ transform: isVisible ? 'translateX(0)' : 'translateX(-110%)' }}
          onClick={(e) => e.stopPropagation()}
        >
            <h2 className="text-xl font-bold text-center mb-4">Чат с ИИ</h2>
            <div ref={chatContainerRef} className="flex-grow overflow-y-auto mb-4 space-y-4 pr-2">
                {chatHistory.map((msg, index) => (
                    <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`p-3 rounded-lg max-w-xs md:max-w-md ${msg.role === 'user' ? 'bg-blue-600' : 'bg-gray-700'}`}>
                            <p className="text-sm">{msg.text}</p>
                        </div>
                    </div>
                ))}
                {isLoading && (
                     <div className="flex justify-start">
                        <div className="p-3 rounded-lg max-w-xs md:max-w-md bg-gray-700">
                           <div className="flex items-center space-x-2">
                               <div className="w-2 h-2 bg-white rounded-full animate-pulse [animation-delay:-0.3s]"></div>
                               <div className="w-2 h-2 bg-white rounded-full animate-pulse [animation-delay:-0.15s]"></div>
                               <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                           </div>
                        </div>
                    </div>
                )}
            </div>
            <div className="flex items-center">
                <input
                    type="text"
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                    placeholder="Что бы вы хотели изменить?"
                    className="flex-grow bg-gray-800 text-white p-2 rounded-l-md border border-gray-600 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    disabled={isLoading}
                />
                <button
                    onClick={handleSendMessage}
                    className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded-r-md disabled:bg-gray-500 transition-colors"
                    disabled={isLoading || !userInput.trim()}
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                </button>
            </div>
        </div>
    );
};

export default AiChatPanel;